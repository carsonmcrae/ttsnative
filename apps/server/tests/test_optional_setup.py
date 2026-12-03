# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify Windows Setup choices are offered without silently installing anything.

Scope: The desktop marker contract and local server endpoints used to review and dismiss choices.
Does NOT belong: Executing Windows Setup or installing models.
"""

from pathlib import Path

import pytest
from fastapi import Request
from fastapi.testclient import TestClient

from ltts.container import Services
from ltts.errors import ForbiddenError
from ltts.optional_setup import _host

ROOT = "/api/setup/components"


@pytest.fixture
def marker(services: Services) -> Path:
    services.settings.agent_kind = "desktop"
    return services.settings.resolved_data_dir.parent / "setup-components.txt"


def test_desktop_reads_saved_choices_until_explicitly_dismissed(client: TestClient, marker: Path) -> None:
    marker.write_bytes(b"TTSNative-components-1\r\nlocal-assistant\r\npiper\r\npiper\r\nunknown\r\nkokoro-cuda\r\n")
    assert client.get(ROOT).json() == {"selected": ["piper", "kokoro-cuda", "local-assistant"]}
    assert marker.is_file()
    assert client.delete(ROOT).json() == {"selected": []}
    assert client.get(ROOT).json() == {"selected": []}
    assert client.delete(ROOT).status_code == 200
    assert not marker.exists()


@pytest.mark.parametrize("data", [b"", b"wrong\r\npiper", b"\xff", b"x" * 257])
def test_invalid_marker_is_ignored(client: TestClient, marker: Path, data: bytes) -> None:
    marker.write_bytes(data)
    assert client.get(ROOT).json() == {"selected": []}
    assert marker.read_bytes() == data


def test_source_run_leaves_desktop_file_alone(client: TestClient, marker: Path, services: Services) -> None:
    services.settings.agent_kind = "source"
    marker.write_bytes(b"TTSNative-components-1\r\npiper\r\n")
    assert client.get(ROOT).json() == {"selected": []}
    assert client.delete(ROOT).status_code == 200
    assert marker.is_file()


def test_remote_call_cannot_see_or_clear_choices(
    client: TestClient, marker: Path, monkeypatch: pytest.MonkeyPatch, services: Services
) -> None:
    marker.write_bytes(b"TTSNative-components-1\r\npiper\r\n")
    monkeypatch.setattr(services.lan, "serving", lambda *_: True)
    request = Request({"type": "http", "app": client.app, "client": ("127.0.0.1", 80), "headers": []})
    with pytest.raises(ForbiddenError, match="Manage optional components"):
        _host(request, services)
    monkeypatch.setattr(services.lan, "serving", lambda *_: False)
    monkeypatch.setattr("ltts.optional_setup.local_peer", lambda *_: False)
    assert client.get(ROOT).status_code == 403
    assert client.delete(ROOT).status_code == 403
    assert marker.is_file()


def test_reparse_marker_is_ignored_without_reading_its_target(
    client: TestClient, marker: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    marker.write_bytes(b"TTSNative-components-1\r\npiper\r\n")
    monkeypatch.setattr(type(marker), "is_symlink", lambda path: path == marker)
    assert client.get(ROOT).json() == {"selected": []}
    assert marker.is_file()
