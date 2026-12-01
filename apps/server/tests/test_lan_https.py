# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Validate opting into LAN HTTPS, preserving the exact Origin check, and secure cookies.

Scope: Certificate configuration, TLS listener state, pairing, and HTTPS/private-device upload
authorization. Does NOT belong: Building or installing trust anchors on a phone.
"""

from __future__ import annotations

import asyncio
import ssl
from pathlib import Path
from typing import Any

import pytest
import uvicorn.config
from fastapi.testclient import TestClient

from lan_support import LAN_ADDRESS, ORIGIN, FakeListener, here
from ltts.container import Services
from ltts.errors import ConflictError
from ltts.lan import listener as listener_module
from ltts.lan.listener import LanListener


@pytest.mark.parametrize(("certificate", "key"), [(True, False), (False, True), (True, True)])
def test_tls_refuses_partial_or_unreadable_configuration(
    certificate: bool, key: bool, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(listener_module, "network_addresses", here)
    lan = LanListener(
        lambda: None,
        certfile=tmp_path / "missing-cert.pem" if certificate else None,
        keyfile=tmp_path / "missing-key.pem" if key else None,
    )
    with pytest.raises(ConflictError) as refused:
        asyncio.run(lan.start("127.0.0.1", 0))
    assert refused.value.code == "lan_tls_config"
    assert not lan.running and lan.port is None and lan.scheme == "http"


def test_tls_configuration_is_loaded_before_the_listener_starts(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(listener_module, "network_addresses", here)
    certificate, key = tmp_path / "cert.pem", tmp_path / "key.pem"
    loaded: list[bool] = []

    def tls(**kwargs: Any) -> ssl.SSLContext:
        assert kwargs["certfile"] == certificate and kwargs["keyfile"] == key
        # An empty password avoids an interactive prompt for an encrypted key in the desktop app.
        assert kwargs["password"] == ""
        loaded.append(True)
        return ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)

    async def app(_scope: Any, _receive: Any, _send: Any) -> None:
        pass

    monkeypatch.setattr(uvicorn.config, "create_ssl_context", tls)

    async def scenario() -> None:
        lan = LanListener(lambda: app, certfile=certificate, keyfile=key)
        await lan.start("127.0.0.1", 0)
        try:
            assert lan.running and lan.scheme == "https" and loaded == [True]
        finally:
            await lan.stop()

    asyncio.run(scenario())


def test_https_changes_require_the_https_origin_and_pairing_cookie(client: TestClient, services: Services) -> None:
    listener = FakeListener()
    listener.scheme = "https"
    services.lan.listener = listener  # type: ignore[assignment]
    origin = f"https://{LAN_ADDRESS}:8765"
    assert client.get("/api/lan").json()["url"] == origin
    headers = {"X-LTTS-Client": "web", "Origin": origin}
    with TestClient(client.app, base_url=origin, client=("192.168.1.50", 50000), headers=headers) as phone:
        raw = {"params": {"filename": "shared.txt"}, "content": b"A shared document."}
        assert phone.post("/api/documents/upload", **raw).status_code == 401
        reply = phone.post("/api/lan/pair", json={"code": services.lan.codes.new().code, "name": "Android"})
        assert reply.status_code == 201
        assert all(flag in reply.headers["set-cookie"] for flag in ("HttpOnly", "Secure", "SameSite=strict"))
        wrong = phone.post("/api/documents/upload", **raw, headers={"Origin": ORIGIN})
        assert wrong.status_code == 403 and wrong.json()["error"]["code"] == "origin_mismatch"
        assert phone.post("/api/documents/upload", **raw).status_code == 201


@pytest.mark.parametrize(("scheme", "port"), [("http", 80), ("https", 443)])
def test_lan_origin_omits_the_default_port(services: Services, scheme: str, port: int) -> None:
    listener = FakeListener()
    listener.scheme, listener.port = scheme, port
    services.lan.listener = listener  # type: ignore[assignment]
    assert services.lan.origin() == f"{scheme}://{LAN_ADDRESS}"
