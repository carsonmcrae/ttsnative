# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise imported audio using disposable libraries and synthetic PCM.

Scope: Test uploads, metadata, placement, replacement, portable restore, cleanup and authorization.
Does NOT belong: Installed desktop checks and speaker measurements.
"""

import io
import struct
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ltts import media_router
from ltts.common import MAX_RIFF_WAVE_BYTES, MB
from ltts.container import Services
from ltts.db import Database
from ltts.errors import InsufficientStorageError
from ltts.lan.policy import refused_remotely
from ltts.media_import_log import record_audio_import
from ltts.media_store import MediaStore
from ltts.recovery_portable import create_archive, restore_archive
from ltts.security import _file_upload

URL = "/api/media"
IMPORT_LOG = "/api/system/storage/audio-imports"


def wav(frames: int = 160, sample: int = 0) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as audio:
        audio.setparams((1, 2, 8000, frames, "NONE", "NONE"))
        audio.writeframes(struct.pack("<h", sample) * frames)
    return buffer.getvalue()


def add(client: TestClient, content: bytes, kind: str = "music") -> str:
    response = client.post(URL, params={"name": "Private chime", "kind": kind}, content=content)
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


def document(client: TestClient) -> str:
    return str(client.post("/api/documents/text", json={"title": "Cue book", "text": "First sentence."}).json()["id"])


def test_import_replace_restore_and_remove(client: TestClient, services: Services, tmp_path: Path) -> None:
    # The source contains metadata that need not be trusted, played, indexed, or kept.
    pcm = wav()
    metadata = b"LIST" + struct.pack("<I", 10) + b"artist=Eve"
    original = tmp_path / "private source.wav"
    original.write_bytes(pcm[:4] + struct.pack("<I", len(pcm) - 8 + len(metadata)) + pcm[8:] + metadata)
    first = add(client, original.read_bytes())
    second = add(client, pcm, "effect")
    doc = document(client)
    arr = f"/api/documents/{doc}/media"
    for item, kind, section in [(first, "music", None), (second, "effect", 0)]:
        assert client.put(arr, json={"kind": kind, "mediaId": item, "sectionIndex": section}).is_success
    management = f"{URL}/{first}"
    preview = management + "/audio"
    assert client.get(preview).content == pcm
    ranged = client.get(preview, headers={"Range": "bytes=0-11"})
    assert ranged.status_code == 206 and ranged.content == pcm[:12]
    assert client.get(f"{arr}/{second}/audio").content == pcm
    assert client.get(f"/api/documents/{document(client)}/media/{second}/audio").status_code == 404
    root = services.settings.path("media", "imports")
    assert len(list(root.iterdir())) == 1
    options = {"name": "Bell", "tags": ["chapter", "chapter"], "volume": 33, "fadeMs": 425, "loop": True}
    result = client.patch(management, json=options).json()
    assert result["tags"] == ["chapter"] and result["volume"] == 33
    assert client.put(preview, content=b"broken audio").status_code == 400
    assert client.get(preview).content == pcm
    changed = wav(sample=120)
    assert client.put(preview, content=changed).json()["id"] == first
    assert len(list(root.iterdir())) == 2
    archive = tmp_path / "media-backup.zip"
    create_archive(services.settings.resolved_data_dir, archive, "essential", 0)
    restored = restore_archive(archive, tmp_path, 0)
    store = MediaStore(Database(restored / "ltts.sqlite3"), restored / "media" / "imports")
    assignments = store.assignments(doc)
    assert [a.media.id for a in assignments] == [first, second]
    copy = assignments[0].media
    assert (copy.name, copy.fade_ms, copy.loop, copy.volume, copy.tags) == ("Bell", 425, True, 33, ["chapter"])
    assert store.path(copy.revision).read_bytes() == changed
    assert client.delete(management).status_code == 204
    assert client.get(arr).json()[0]["media"]["id"] == second
    assert client.get(f"{URL}/{second}/audio").content == pcm
    assert client.delete(f"{URL}/{second}").status_code == 204
    assert client.get(arr).json() == [] and not list(root.iterdir())
    assert original.read_bytes().endswith(metadata)
    history = client.get(IMPORT_LOG).json()
    assert [(row["kind"], row["action"], row["sizeBytes"]) for row in history] == [
        ("music", "replaced", len(changed)),
        ("effect", "imported", len(pcm)),
        ("music", "imported", len(pcm)),
    ]
    assert all(set(row) == {"kind", "action", "sizeBytes", "occurredAt"} for row in history)


def test_audio_import_log_retains_only_the_latest_entries(client: TestClient, services: Services) -> None:
    assert client.get(IMPORT_LOG).json() == []
    assert refused_remotely("GET", IMPORT_LOG)
    with services.db.connect() as conn:
        for size in range(55):
            record_audio_import(conn, "music", size + 1, replaced=False)
    assert [row["sizeBytes"] for row in client.get(IMPORT_LOG).json()] == list(range(55, 5, -1))


def test_missing_file_repair_validation_and_host_policy(client: TestClient, services: Services) -> None:
    item = add(client, wav())
    meta = client.get(URL).json()[0]
    leaf = services.settings.path("media", "imports") / (meta["revision"] + ".wav")
    leaf.unlink()
    audio = f"{URL}/{item}/audio"
    assert not client.get(URL).json()[0]["available"]
    assert client.get(audio).status_code == 404
    assert client.put(audio, content=wav()).json()["available"]
    doc = document(client)
    arr = f"/api/documents/{doc}/media"
    for kind, section, media_id, status in [
        ("effect", None, item, 400),
        ("music", 550, item, 404),
        ("music", None, "a" * 32, 404),
        ("music", -1, item, 422),
    ]:
        assert client.put(arr, json={"kind": kind, "sectionIndex": section, "mediaId": media_id}).status_code == status
    assert client.put(arr, json={"kind": "music", "sectionIndex": None, "mediaId": item}).is_success
    assert client.put(arr, json={"kind": "music", "sectionIndex": None, "mediaId": None}).json() == []
    assert client.post(URL, params={"name": "hidden\u202ename", "kind": "music"}, content=wav()).status_code == 400
    for verb, path in [("POST", URL), ("GET", URL), ("PUT", audio), ("DELETE", f"{URL}/{item}"), ("PUT", arr)]:
        assert refused_remotely(verb, path)
    assert not refused_remotely("GET", arr)
    assert not refused_remotely("GET", f"{arr}/{item}/audio")
    assert refused_remotely("GET", audio)


@pytest.mark.parametrize(
    ("data", "code"),
    [
        (b"ID3not-a-supported-file", "unsupported_audio"),
        (wav()[:-2], "invalid_audio"),
        (wav()[:20] + struct.pack("<H", 3) + wav()[22:], "unsupported_audio"),
        (wav()[:28] + struct.pack("<I", 1) + wav()[32:], "invalid_audio"),
    ],
)
def test_bad_input_never_leaves_files(client: TestClient, services: Services, data: bytes, code: str) -> None:
    response = client.post(URL, params={"name": "Invalid", "kind": "effect"}, content=data)
    assert response.status_code == 400 and response.json()["error"]["code"] == code
    assert client.get(URL).json() == []
    assert not list(services.settings.path("media", "imports").iterdir())


@pytest.mark.parametrize(("kind", "frames"), [("music", 13 * MB), ("effect", 8_000 * 61)])
def test_imports_audio_above_document_size_and_previous_duration_limits(
    client: TestClient, kind: str, frames: int
) -> None:
    content = wav(frames=frames)
    item = add(client, content, kind)
    record = client.get(URL).json()[0]
    assert (record["id"], record["sizeBytes"], record["durationSeconds"]) == (item, len(content), frames / 8000)
    assert client.get(f"{URL}/{item}/audio", headers={"Range": "bytes=0-43"}).content == content[:44]


def test_rejects_missing_or_oversized_claim_and_bounds_stream_to_declared_bytes(client: TestClient) -> None:
    params = {"name": "Sound", "kind": "music"}
    chunked = client.post(URL, params=params, content=iter((wav(),)))
    assert chunked.status_code == 400 and chunked.json()["error"]["code"] == "audio_length_required"
    oversized = client.post(URL, params=params, headers={"Content-Length": str(MAX_RIFF_WAVE_BYTES + 1)})
    assert oversized.status_code == 413
    assert oversized.json()["error"]["details"]["limitBytes"] == MAX_RIFF_WAVE_BYTES
    underreported = client.post(URL, params=params, headers={"Content-Length": "44"}, content=wav())
    assert underreported.status_code == 413
    assert client.get(URL).json() == []


def test_only_the_exact_audio_upload_methods_bypass_the_non_file_cap() -> None:
    media = f"{URL}/{'a' * 32}"
    assert _file_upload("POST", URL)
    assert _file_upload("PUT", f"{media}/audio")
    assert _file_upload("PUT", f"/api/agent/v1/actions/media_replace_audio/{'a' * 32}")
    assert not _file_upload("GET", f"{media}/audio")
    assert not _file_upload("PATCH", media)
    assert not _file_upload("PUT", "/api/agent/v1/actions/media_replace_audio")


def test_import_rechecks_free_space_after_spooling(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    content = wav()
    checks = []

    def disk_check(_directory: Path, needed: int, _reserve: int) -> None:
        checks.append(needed)
        if len(checks) == 2:
            raise InsufficientStorageError("The disk filled during upload.")

    monkeypatch.setattr(media_router, "ensure_free_space", disk_check)
    response = client.post(URL, params={"name": "Sound", "kind": "music"}, content=content)
    assert response.status_code == 507 and checks == [2 * len(content), len(content)]
    assert client.get(URL).json() == [] and not list(services.settings.path("tmp").iterdir())
