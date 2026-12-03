# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Connect the assistant to a user-selected OpenAI-compatible Chat Completions API.

Scope: Connection validation, credential storage, bounded writing requests and streamed replies.
Does NOT belong: Application tools, model installation or direct browser requests to a provider.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from ipaddress import ip_address
from threading import RLock
from time import monotonic
from typing import Any
from urllib.parse import urlsplit

import httpx
from pydantic import ConfigDict, Field, SecretStr, field_validator

from ltts.common import ApiModel, new_id
from ltts.errors import AppError, EngineUnavailableError
from ltts.local_model import LocalModel, LocalRuntime, ModelCanceledError, ModelReply, ModelRequest
from ltts.secrets import SecretStore

_CONNECTION_NAME = "assistant-custom-connection"
_REQUEST_SECONDS = 120.0
_TIMEOUT = httpx.Timeout(_REQUEST_SECONDS, connect=5.0, pool=5.0, write=5.0)
_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
_MAX_REPLY = 8_000
_MAX_TOKENS = 2_048
_INVALID_URL = re.compile(r"[\s\x00-\x1f\x7f\\?#]")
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


class CustomAssistantUpdate(ApiModel):
    model_config = ConfigDict(extra="forbid")

    base_url: str = Field(min_length=1, max_length=400)
    model: str = Field(min_length=1, max_length=160)
    api_key: SecretStr | None = Field(default=None, max_length=4_000)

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
        return CustomAssistantSettings(base_url=self.base_url, model=self.model, has_key=bool(self.api_key))


class CustomAssistantStore:
    def __init__(self, secrets: SecretStore):
        self._secrets = secrets
        self._lock = RLock()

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
            key = body.api_key
            if current is not None and current.base_url == body.base_url and key is None:
                key = current.api_key
            key = key if key else None
            if current and (body.base_url, body.model, key) == (current.base_url, current.model, current.api_key):
                return current.summary()
            stored = _Connection(base_url=body.base_url, model=body.model, api_key=key, revision=new_id())
            data = stored.model_dump(exclude={"api_key"})
            data["api_key"] = key.get_secret_value() if key is not None else None
            self._secrets.set(_CONNECTION_NAME, json.dumps(data))
            return stored.summary()

    def forget(self) -> None:
        with self._lock:
            self._secrets.delete(_CONNECTION_NAME)


def _error(message: str, code: str = "assistant_custom_response") -> EngineUnavailableError:
    return EngineUnavailableError(message, code=code)


def _check_canceled(request: ModelRequest) -> None:
    if request.cancel is not None and request.cancel.is_set():
        raise ModelCanceledError()


def _chunks(response: httpx.Response, request: ModelRequest, deadline: float) -> Iterator[bytes]:
    total = 0
    for chunk in response.iter_bytes():
        _check_canceled(request)
        if monotonic() > deadline:
            raise _error("The writing endpoint took too long to respond.", "assistant_custom_timeout")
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
    return choices[0]


def _content(choice: dict[str, Any], part: str) -> str:
    message = choice.get(part)
    if isinstance(message, dict) and isinstance(text := message.get("content"), str):
        return text
    return ""


def _lines(chunks: Iterator[bytes]) -> Iterator[bytes]:
    remainder = bytearray()
    for chunk in chunks:
        parts = chunk.split(b"\n")
        remainder.extend(parts[0])
        if len(parts) > 1:
            yield bytes(remainder)
            yield from parts[1:-1]
            remainder = bytearray(parts[-1])
    if remainder:
        yield bytes(remainder)


def _stream_content(chunks: Iterator[bytes], request: ModelRequest) -> str:
    reply = ""
    for line in _lines(chunks):
        if not line.startswith(b"data:"):
            continue
        event = line[5:].strip()
        if event == b"[DONE]":
            return reply
        data = _decode(event)
        if data.get("choices") == [] and isinstance(data.get("usage"), dict):
            continue
        choice = _choice(data)
        token = _content(choice, "delta")[: _MAX_REPLY - len(reply)]
        if token:
            reply += token
            if request.on_token is not None:
                request.on_token(token)
        if choice.get("finish_reason") is not None or len(reply) == _MAX_REPLY:
            return reply
    raise _error("The writing endpoint stopped before finishing its reply.")


def _status_error(status: int) -> EngineUnavailableError:
    if status in (401, 403):
        return _error(
            "The writing endpoint denied access. Check your API key and model permissions.", "assistant_custom_auth"
        )
    if status == 404:
        return _error("The writing endpoint could not find the API or model. Check the base URL and model identifier.")
    if status == 429:
        return _error(
            "The writing endpoint is at its rate or usage limit. Try again later.", "assistant_custom_rate_limit"
        )
    if 300 <= status < 400:
        return _error("The writing endpoint redirected the request. Use its exact API base URL.")
    return _error(f"The writing endpoint rejected the request (HTTP {status}).")


def _limit_parameter_rejected(response: httpx.Response, request: ModelRequest, deadline: float) -> bool:
    if response.status_code != 400:
        return False
    try:
        error = _decode(b"".join(_chunks(response, request, deadline))).get("error")
    except EngineUnavailableError:
        return False
    return (
        isinstance(error, dict)
        and error.get("param") == "max_tokens"
        and error.get("code") in ("unsupported_parameter", "unknown_parameter")
    )


class CustomAssistantProvider:
    id = "custom"

    def __init__(self, connection: _Connection | None, transport: httpx.BaseTransport | None = None):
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

    def reply(self, request: ModelRequest) -> ModelReply:
        _check_canceled(request)
        if request.tools:
            raise AppError("Custom writing connections support writing only.", code="assistant_model_no_tools")
        connection = self._configured()
        model = self.inspect(request.model)
        if request.expected_digest != model.digest:
            raise AppError("Verify this writing connection again.", code="assistant_verify_model")
        key = connection.api_key
        headers = {"Accept-Encoding": "identity"}
        if key is not None:
            headers["Authorization"] = f"Bearer {key.get_secret_value()}"
        with httpx.Client(
            headers=headers,
            timeout=_TIMEOUT,
            trust_env=False,
            follow_redirects=False,
            transport=self._transport,
        ) as client:
            return self._complete(client, connection.base_url + "/chat/completions", request)

    @staticmethod
    def _complete(client: httpx.Client, url: str, request: ModelRequest) -> ModelReply:
        payload = {"model": request.model, "messages": request.messages, "stream": request.on_token is not None}
        deadline = monotonic() + _REQUEST_SECONDS
        try:
            with client.stream("POST", url, json={**payload, "max_tokens": _MAX_TOKENS}) as response:
                if not _limit_parameter_rejected(response, request, deadline):
                    return _read_reply(response, request, deadline)
            _check_canceled(request)
            with client.stream("POST", url, json={**payload, "max_completion_tokens": _MAX_TOKENS}) as response:
                return _read_reply(response, request, deadline)
        except httpx.TimeoutException:
            raise _error("The writing endpoint took too long to respond.", "assistant_custom_timeout") from None
        except httpx.RequestError:
            raise _error(
                "Could not reach the writing endpoint. Check its address and connection.",
                "assistant_custom_unreachable",
            ) from None


def _read_reply(response: httpx.Response, request: ModelRequest, deadline: float) -> ModelReply:
    if not response.is_success:
        raise _status_error(response.status_code)
    chunks = _chunks(response, request, deadline)
    if response.headers.get("content-type", "").split(";", 1)[0].strip().lower() == "text/event-stream":
        text = _stream_content(chunks, request)
    else:
        text = _content(_choice(_decode(b"".join(chunks))), "message")[:_MAX_REPLY]
    text = text.strip()
    if not text:
        raise _error("The writing endpoint did not return any text.")
    return ModelReply(content=text)
