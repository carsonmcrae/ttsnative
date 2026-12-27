# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Connect the assistant to a user-selected OpenAI-compatible Chat Completions API.

Scope: Connection validation, credential storage, bounded writing requests and streamed replies.
Does NOT belong: Application tools, model installation or direct browser requests to a provider.
"""

from __future__ import annotations

import asyncio
import json
import re
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from contextlib import contextmanager
from ipaddress import ip_address
from threading import Event, RLock
from typing import Any
from urllib.parse import urlsplit

import httpx
from anyio import CancelScope
from pydantic import ConfigDict, Field, SecretStr, field_validator

from ltts.common import ApiModel, new_id
from ltts.errors import AppError, ConflictError, EngineUnavailableError
from ltts.local_model import LocalModel, LocalRuntime, ModelCanceledError, ModelReply, ModelRequest
from ltts.secrets import SecretStore

_CONNECTION_NAME = "assistant-custom-connection"
_REQUEST_SECONDS = 120.0
_TIMEOUT = httpx.Timeout(_REQUEST_SECONDS, connect=5.0, pool=5.0, write=5.0)
_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
_MAX_REPLY = 8_000
_MAX_TOKENS = 2_048
_CANCEL_POLL_SECONDS = 0.05
_INVALID_URL = re.compile(r"\s|[\x00-\x1f\x7f\\?#]")
_KEY = re.compile(r"[!-~]*")


def _loopback(host: str) -> bool:
    try:
        return ip_address(host).is_loopback
    except ValueError:
        return False


def _base_url(value: str) -> str:
    raw = value.strip()
    try:
        netloc = urlsplit(raw).netloc
        url = httpx.URL(raw)
    except (httpx.InvalidURL, ValueError):
        raise ValueError("Enter a valid Chat Completions API base URL.") from None
    if _INVALID_URL.search(raw) or not url.host or "@" in netloc:
        raise ValueError("Enter a base URL without credentials, a query, or a fragment.")
    if url.scheme == "http" and url.host == "localhost":
        url = url.copy_with(host="127.0.0.1")
    if url.scheme != "https" and not (url.scheme == "http" and _loopback(url.host)):
        raise ValueError("Use HTTPS or an HTTP loopback address.")
    return str(url).rstrip("/")


class CustomAssistantSettings(ApiModel):
    base_url: str | None = None
    model: str | None = None
    has_key: bool = False
    revision: str | None = None


class CustomAssistantUpdate(ApiModel):
    model_config = ConfigDict(extra="forbid")

    base_url: str = Field(min_length=1, max_length=400)
    model: str = Field(min_length=1, max_length=160)
    api_key: SecretStr | None = Field(default=None, max_length=4_000)
    custom_revision: str | None = Field(default=None, pattern=r"^[0-9a-f]{32}$")

    @field_validator("base_url")
    @classmethod
    def _url(cls, value: str) -> str:
        return _base_url(value)

    @field_validator("model")
    @classmethod
    def _model(cls, value: str) -> str:
        name = value.strip()
        if not name or not name.isprintable():
            raise ValueError("Enter the exact model identifier from the provider.")
        return name

    @field_validator("api_key")
    @classmethod
    def _api_key(cls, value: SecretStr | None) -> SecretStr | None:
        if value is None:
            return None
        key = value.get_secret_value().strip()
        if not _KEY.fullmatch(key):
            raise ValueError("Enter the API key as a single token.")
        return SecretStr(key)


class _Connection(CustomAssistantUpdate):
    revision: str

    def summary(self) -> CustomAssistantSettings:
        return CustomAssistantSettings(
            base_url=self.base_url, model=self.model, has_key=bool(self.api_key), revision=self.revision
        )


class CustomAssistantStore:
    def __init__(self, secrets: SecretStore):
        self._secrets = secrets
        self._lock = RLock()
        self._requests: set[Event] = set()
        self._closing = False

    @contextmanager
    def active_request(self, stopped: Event, revision: str | None = None) -> Iterator[None]:
        with self._lock:
            if self._closing:
                raise ConflictError("TTSNative is shutting down.", code="assistant_custom_canceled")
            if revision is not None:
                current = self.connection()
                if current is None or revision != current.revision:
                    raise custom_connection_changed()
            self._requests.add(stopped)
        try:
            yield
        finally:
            with self._lock:
                self._requests.remove(stopped)

    def cancel_requests(self) -> None:
        with self._lock:
            for stopped in self._requests:
                stopped.set()

    def start(self) -> None:
        with self._lock:
            self._closing = False

    def close(self) -> None:
        with self._lock:
            self._closing = True
            self.cancel_requests()

    def connection(self) -> _Connection | None:
        # Store the endpoint, model, key and verification revision as one atomic credential.
        with self._lock:
            try:
                stored = self._secrets.get(_CONNECTION_NAME)
            except FileNotFoundError:
                # A second server process can forget the connection between stat and read.
                return None
            return _Connection.model_validate_json(stored) if stored is not None else None

    def settings(self) -> CustomAssistantSettings:
        current = self.connection()
        return current.summary() if current else CustomAssistantSettings()

    def save(self, body: CustomAssistantUpdate) -> CustomAssistantSettings:
        with self._lock:
            current = self.connection()
            if "custom_revision" in body.model_fields_set and body.custom_revision != (
                current.revision if current else None
            ):
                raise custom_connection_changed()
            key = body.api_key
            if current is not None and current.base_url == body.base_url and key is None:
                key = current.api_key
            key = key if key else None
            if current and (body.base_url, body.model, key) == (current.base_url, current.model, current.api_key):
                return current.summary()
            stored = _Connection(base_url=body.base_url, model=body.model, api_key=key, revision=new_id())
            data = stored.model_dump(exclude={"api_key", "custom_revision"})
            data["api_key"] = key.get_secret_value() if key is not None else None
            self._secrets.set(_CONNECTION_NAME, json.dumps(data))
            self.cancel_requests()
            return stored.summary()

    def forget(self) -> None:
        with self._lock:
            self._secrets.delete(_CONNECTION_NAME)
            self.cancel_requests()


def _error(message: str, code: str = "assistant_custom_response") -> EngineUnavailableError:
    return EngineUnavailableError(message, code=code)


def custom_connection_changed() -> ConflictError:
    return ConflictError("Reload and verify the current writing connection.", code="assistant_custom_changed")


def _check_canceled(request: ModelRequest) -> None:
    if request.cancel is not None and request.cancel.is_set():
        raise ModelCanceledError()


async def _wait_for_stop(stopped: Event) -> None:
    while not stopped.is_set():  # noqa: ASYNC110 - configuration and shutdown can signal from another thread.
        await asyncio.sleep(_CANCEL_POLL_SECONDS)


async def _with_cancel(stopped: Event | None, run: Callable[[], Awaitable[ModelReply]]) -> ModelReply:
    async def exchange() -> ModelReply:
        return await run()

    try:
        async with asyncio.timeout(_REQUEST_SECONDS):
            if stopped is None:
                return await run()
            response = asyncio.create_task(exchange())
            cancel = asyncio.create_task(_wait_for_stop(stopped))
            try:
                await asyncio.wait((cancel, response), return_when=asyncio.FIRST_COMPLETED)
                if stopped.is_set():
                    raise ModelCanceledError()
                return response.result()
            finally:
                response.cancel()
                cancel.cancel()
                with CancelScope(shield=True):
                    await asyncio.gather(response, cancel, return_exceptions=True)
    except TimeoutError:
        raise _error("The writing endpoint took too long to respond.", "assistant_custom_timeout") from None


async def _chunks(response: httpx.Response, request: ModelRequest) -> AsyncIterator[bytes]:
    if response.headers.get("content-encoding", "identity").strip().lower() != "identity":
        raise _error("The writing endpoint sent unexpected compressed data.")
    total = 0
    async for chunk in response.aiter_bytes():
        _check_canceled(request)
        total += len(chunk)
        if total > _MAX_RESPONSE_BYTES:
            raise _error("The writing endpoint sent too much response data.")
        yield chunk
    _check_canceled(request)


def _decode(raw: bytes) -> dict[str, Any]:
    try:
        data = json.loads(raw)
    except (ValueError, RecursionError):
        raise _error("The writing endpoint sent an unreadable response.") from None
    if not isinstance(data, dict):
        raise _error("The writing endpoint sent an unreadable response.")
    return data


def _choice(data: dict[str, Any]) -> dict[str, Any]:
    choices = data.get("choices")
    if not isinstance(choices, list) or len(choices) != 1 or not isinstance(choices[0], dict):
        raise _error("The writing endpoint did not send a Chat Completions reply.")
    choice = choices[0]
    _check_provider_error(choice)
    return choice


def _check_provider_error(data: dict[str, Any]) -> None:
    if data.get("error") is not None or data.get("finish_reason") == "error":
        raise _error("The writing endpoint reported an error before finishing its reply.")


async def _read_object(response: httpx.Response, request: ModelRequest) -> dict[str, Any]:
    body = bytearray()
    async for chunk in _chunks(response, request):
        body.extend(chunk)
    return _decode(bytes(body))


def _content(choice: dict[str, Any], part: str) -> str:
    message = choice.get(part)
    if isinstance(message, dict) and isinstance(text := message.get("content"), str):
        return text
    return ""


async def _lines(chunks: AsyncIterator[bytes]) -> AsyncIterator[bytes]:
    remainder = bytearray()
    async for chunk in chunks:
        parts = chunk.split(b"\n")
        remainder.extend(parts[0])
        if len(parts) > 1:
            yield bytes(remainder)
            for line in parts[1:-1]:
                yield line
            remainder = bytearray(parts[-1])
    if remainder:
        yield bytes(remainder)


def _redact(text: str, key: str) -> str:
    return text.replace(key, "…") if key else text


class _StreamRedactor:
    def __init__(self, key: str, request: ModelRequest):
        self._key = key
        self._on_token = request.on_token
        self._tail = ""

    def emit(self, token: str, *, final: bool = False) -> None:
        text = _redact(self._tail + token, self._key)
        reserve = 0 if final else max(0, len(self._key) - 1)
        end = max(0, len(text) - reserve)
        if end and self._on_token is not None:
            self._on_token(text[:end])
        self._tail = text[end:]


async def _stream_content(chunks: AsyncIterator[bytes], request: ModelRequest, key: str) -> str:
    reply = ""
    redactor = _StreamRedactor(key, request)
    async for line in _lines(chunks):
        if not line.startswith(b"data:"):
            continue
        event = line[5:].strip()
        if event == b"[DONE]":
            break
        data = _decode(event)
        _check_provider_error(data)
        if data.get("choices") == [] and isinstance(data.get("usage"), dict):
            continue
        choice = _choice(data)
        token = _content(choice, "delta")[: _MAX_REPLY - len(reply)]
        if token:
            reply += token
            redactor.emit(token)
        if choice.get("finish_reason") is not None or len(reply) == _MAX_REPLY:
            break
    else:
        raise _error("The writing endpoint stopped before finishing its reply.")
    redactor.emit("", final=True)
    return _redact(reply, key)


def _status_error(status: int) -> EngineUnavailableError:
    if status in (401, 403):
        return _error(
            "The writing endpoint denied access. Check your API key and model permissions.", "assistant_custom_auth"
        )
    if status == 404:
        return _error("The writing endpoint could not find the API or model. Check the base URL and model identifier.")
    if status == 402:
        return _error("The writing endpoint reported a billing or credit limit.", "assistant_custom_quota")
    if status == 429:
        return _error(
            "The writing endpoint is at its rate or usage limit. Try again later.", "assistant_custom_rate_limit"
        )
    if 300 <= status < 400:
        return _error("The writing endpoint redirected the request. Use its exact API base URL.")
    return _error(f"The writing endpoint rejected the request (HTTP {status}).")


async def _limit_parameter_rejected(response: httpx.Response, request: ModelRequest) -> bool:
    if response.status_code != 400:
        return False
    try:
        error = (await _read_object(response, request)).get("error")
    except EngineUnavailableError:
        return False
    return (
        isinstance(error, dict)
        and error.get("param") == "max_tokens"
        and error.get("code") in ("unsupported_parameter", "unknown_parameter")
    )


class CustomAssistantProvider:
    id = "custom"

    def __init__(self, connection: _Connection | None, transport: httpx.AsyncBaseTransport | None = None):
        self._connection = connection
        self._transport = transport

    def status(self) -> LocalRuntime:
        connection = self._connection
        if connection is None:
            return LocalRuntime(provider=self.id, state="missing")
        return LocalRuntime(provider=self.id, state="ready", models=[self.inspect(connection.model)])

    def inspect(self, model: str) -> LocalModel:
        connection = self._configured()
        if model != connection.model:
            raise _error("Choose the model configured for this writing endpoint.", "assistant_model_unavailable")
        return LocalModel(name=model, digest=connection.revision, streaming=True)

    def _configured(self) -> _Connection:
        if self._connection is None:
            raise _error("Save a custom writing connection in assistant settings.", "assistant_custom_not_configured")
        return self._connection

    async def reply(self, request: ModelRequest) -> ModelReply:
        _check_canceled(request)
        if request.tools:
            raise AppError("Custom writing connections support writing only.", code="assistant_model_no_tools")
        connection = self._configured()
        model = self.inspect(request.model)
        if request.expected_digest != model.digest:
            raise AppError("Verify this writing connection again.", code="assistant_verify_model")
        key = connection.api_key.get_secret_value() if connection.api_key is not None else ""
        headers = {"Accept-Encoding": "identity"}
        if key:
            headers["Authorization"] = f"Bearer {key}"
        url = connection.base_url + "/chat/completions"
        async with httpx.AsyncClient(
            headers=headers, timeout=_TIMEOUT, trust_env=False, transport=self._transport
        ) as client:
            return await _with_cancel(request.cancel, lambda: self._complete(client, url, request, key))

    @staticmethod
    async def _complete(client: httpx.AsyncClient, url: str, request: ModelRequest, key: str) -> ModelReply:
        _check_canceled(request)
        payload = {"model": request.model, "messages": request.messages, "stream": request.on_token is not None}
        try:
            async with client.stream(
                "POST", url, json={**payload, "max_tokens": _MAX_TOKENS}, follow_redirects=False
            ) as response:
                if not await _limit_parameter_rejected(response, request):
                    return await _read_reply(response, request, key)
            _check_canceled(request)
            async with client.stream(
                "POST", url, json={**payload, "max_completion_tokens": _MAX_TOKENS}, follow_redirects=False
            ) as response:
                return await _read_reply(response, request, key)
        except httpx.TimeoutException:
            raise _error("The writing endpoint took too long to respond.", "assistant_custom_timeout") from None
        except httpx.RequestError:
            raise _error(
                "Could not reach the writing endpoint. Check its address and connection.",
                "assistant_custom_unreachable",
            ) from None


async def _read_reply(response: httpx.Response, request: ModelRequest, key: str) -> ModelReply:
    if not response.is_success:
        raise _status_error(response.status_code)
    if response.headers.get("content-type", "").split(";", 1)[0].strip().lower() == "text/event-stream":
        text = await _stream_content(_chunks(response, request), request, key)
    else:
        data = await _read_object(response, request)
        _check_provider_error(data)
        text = _redact(_content(_choice(data), "message")[:_MAX_REPLY], key)
    text = text.strip()
    if not text:
        raise _error("The writing endpoint did not return any text.")
    return ModelReply(content=text)
