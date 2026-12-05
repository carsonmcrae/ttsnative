# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the standalone clients against a running TTSNative application.

Scope: A disposable library, real CLI and stdio processes, and deterministic audio export.
Does NOT belong: Installed app acceptance, paid models, or voice quality.
"""

from __future__ import annotations

import json
import shutil
import socket
import subprocess
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
import uvicorn

from ltts.app import create_app
from ltts.config import Settings
from ltts.container import Services

_SCRIPTS = Path(__file__).resolve().parents[3] / "integrations" / "agent-skills" / "ttsnative-reader" / "scripts"


@pytest.fixture
def agent_discovery(settings: Settings, services: Services, tmp_path: Path) -> Iterator[Path]:
    discovery = tmp_path / "discovery"
    settings.manuscript_backup_dir = tmp_path / "manuscript-backups"
    settings.agent_discovery_dir = discovery
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        settings.agent_port = listener.getsockname()[1]
        app = create_app(settings, services=services)
        server = uvicorn.Server(uvicorn.Config(app, log_config=None, access_log=False, timeout_graceful_shutdown=2))
        worker = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        worker.start()
        try:
            deadline = time.monotonic() + 10
            while not server.started and worker.is_alive() and time.monotonic() < deadline:
                time.sleep(0.02)
            assert server.started
            yield discovery
        finally:
            server.should_exit = True
            worker.join(timeout=10)
            assert not worker.is_alive()


def _run(discovery: Path, script: str, args: list[str], body: str = "") -> subprocess.CompletedProcess[str]:
    node = shutil.which("node")
    assert node is not None, "The automation tests need the repository’s Node.js runtime."
    return subprocess.run(  # noqa: S603 - fixed test scripts and synthetic fixture inputs
        [node, str(_SCRIPTS / script), *args, "--discovery-dir", str(discovery)],
        input=body,
        encoding="utf-8",
        capture_output=True,
        check=False,
        timeout=15,
    )


def _call(
    discovery: Path,
    name: str,
    data: dict[str, Any] | None = None,
    *,
    confirmed: bool = False,
    output: Path | None = None,
) -> Any:
    args = ["call", name, "--input-json", "-"]
    if confirmed:
        args += ["--confirm-operation", name]
    if output is not None:
        args += ["--output", str(output)]
    result = _run(discovery, "ttsnative-cli.mjs", args, json.dumps(data or {}))
    assert result.returncode == 0, result.stdout
    return json.loads(result.stdout)["data"]


def _read_with_mcp(discovery: Path, manuscript_id: str) -> dict[str, Any]:
    params = {
        "_meta": {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {},
        }
    }
    messages = [
        {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": params},
        {
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {**params, "name": "manuscripts_get", "arguments": {"path": {"manuscript_id": manuscript_id}}},
        },
    ]
    result = _run(
        discovery,
        "ttsnative-mcp.mjs",
        ["--only-tool", "manuscripts_get", "--read-only"],
        "".join(json.dumps(message) + "\n" for message in messages),
    )
    assert result.returncode == 0, result.stderr
    listing, turn = map(json.loads, result.stdout.splitlines())
    assert [tool["name"] for tool in listing["result"]["tools"]] == ["manuscripts_get"]
    assert not turn["result"]["isError"]
    return json.loads(turn["result"]["content"][0]["text"])


def _save(discovery: Path, manuscript: dict[str, Any], text: str) -> dict[str, Any]:
    return _call(
        discovery,
        "manuscripts_update",
        {
            "path": {"manuscript_id": manuscript["id"]},
            "body": {
                "title": manuscript["title"],
                "author": manuscript["author"],
                "revision": manuscript["revision"],
                "chapters": [{**manuscript["chapters"][0], "text": text}],
            },
        },
        confirmed=True,
    )


def test_clients_create_read_revise_and_recover_a_manuscript(agent_discovery: Path) -> None:
    discovery = agent_discovery
    title = "Synthetic Agent Journey"
    draft = _call(discovery, "manuscripts_create", {"body": {"title": title}})
    original = _save(discovery, draft, "First synthetic paragraph.")
    assert _read_with_mcp(discovery, draft["id"])["chapters"] == original["chapters"]
    _call(discovery, "manuscript_backups_create", {"body": {"manuscriptId": draft["id"]}}, confirmed=True)
    snapshot = next(
        item for item in _call(discovery, "manuscript_backups_list") if item["revision"] == original["revision"]
    )
    later = _save(discovery, original, "Second synthetic paragraph.")
    recovered = _call(
        discovery, "manuscript_backups_restore", {"path": {"snapshot_id": snapshot["id"]}}, confirmed=True
    )
    assert recovered["id"] != draft["id"]
    assert recovered["chapters"][0]["text"] == "First synthetic paragraph."
    assert _read_with_mcp(discovery, draft["id"]) == later


def test_cli_finds_a_document_applies_rules_and_downloads_audio(agent_discovery: Path, tmp_path: Path) -> None:
    discovery = agent_discovery
    document = _call(
        discovery,
        "documents_paste",
        {"body": {"title": "Seaglass Fixture", "text": "Two synthetic sentences. Listen."}},
    )
    hits = _call(discovery, "discovery_search", {"query": {"q": "Seaglass Fixture"}})
    assert document["id"] in json.dumps(hits)
    path = {"document_id": document["id"]}
    rules = _call(discovery, "narration_rules_get", {"path": path})
    changed = _call(
        discovery,
        "narration_rules_update",
        {
            "path": path,
            "body": {
                "expectedRevision": rules["revision"],
                "rules": [{"trigger": "paragraph", "enabled": True, "value": 50}],
            },
        },
    )
    assert changed["rules"][0]["value"] == 50
    job = _call(
        discovery,
        "exports_create",
        {"body": {"documentId": document["id"], "voiceId": "kokoro:alpha", "format": "wav"}},
    )
    job_path = {"job_id": job["id"]}
    for _ in range(15):
        if _call(discovery, "jobs_get", {"path": job_path})["status"] == "succeeded":
            break
        time.sleep(0.1)
    output = tmp_path / "synthetic-audiobook.wav"
    result = _call(discovery, "exports_download", {"path": job_path}, output=output)
    assert result["bytes"] > 44
    header = output.read_bytes()[:12]
    assert header[:4] == b"RIFF" and header[8:] == b"WAVE"
