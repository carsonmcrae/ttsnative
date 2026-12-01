# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise malformed files and interrupted reads.

Scope: Test invalid chunks, protected filesystem boundaries and concurrent readers.
Does NOT belong: User interface or audio rendering.
"""

import struct
from pathlib import Path
from typing import BinaryIO

import pytest
from fastapi.testclient import TestClient

from ltts import media_store, media_wav
from ltts.container import Services
from ltts.errors import AppError, ConflictError
from ltts.media_store import MediaStore
from test_imported_media import URL, add, wav


def riff(chunks: bytes) -> bytes:
    return b"RIFF" + struct.pack("<I", 4 + len(chunks)) + b"WAVE" + chunks


@pytest.mark.parametrize(
    "chunks",
    [
        b"x",
        b"JUNK" + struct.pack("<I", 4000),
        b"JUNK" + bytes(4),
        b"data" + bytes(4),
        b"fmt " + bytes(4),
        wav()[12:] * 2,
        wav()[12:] + b"data" + bytes(4),
        (b"JUNK" + bytes(4)) * 257,
    ],
)
def test_refuses_invalid_chunks(tmp_path: Path, chunks: bytes) -> None:
    source = tmp_path / "bad.wav"
    source.write_bytes(riff(chunks))
    with pytest.raises(AppError):
        media_wav.canonicalize(source, tmp_path / "output", "music")


def test_refuses_early_eof_after_validating_layout(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    source = tmp_path / "truncated.wav"
    source.write_bytes(wav())
    original = media_wav._layout

    def truncate(audio: BinaryIO, size: int) -> tuple[bytes, int, int]:
        fmt, _, length = original(audio, size)
        return fmt, size, length  # simulate truncation between layout validation and payload copy

    monkeypatch.setattr(media_wav, "_layout", truncate)
    with pytest.raises(AppError, match="incomplete"):
        media_wav.canonicalize(source, tmp_path / "output", "effect")


def test_store_rejects_links_unavailable_paths_and_non_media_ids(
    client: TestClient,
    services: Services,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    root = services.settings.resolved_data_dir
    (root / "media").write_bytes(b"not a directory")
    assert client.get(URL).status_code == 409
    (root / "media").unlink()
    with monkeypatch.context() as patched:
        patched.setattr(media_store, "linked", lambda _: True)
        assert client.get(URL).status_code == 409
    store = MediaStore(services.db, media_store.managed_dir(services.settings, "media", "imports"))
    with pytest.raises(ConflictError):
        store.path("../private")
    assert client.get("/api/documents/" + "a" * 32 + "/media").status_code == 404
    assert client.get(URL + "/not-an-id/audio").status_code == 422
    item = add(client, wav())
    assert (
        client.patch(
            f"{URL}/{item}", json={"name": "x", "tags": ["\u202ehidden"], "loop": False, "volume": 0, "fadeMs": 0}
        ).status_code
        == 422
    )
    file = next(store.root.iterdir())
    file.unlink()
    assert client.delete(f"{URL}/{item}").is_success


def test_replace_during_playback_pins_previous_bytes(client: TestClient, services: Services) -> None:
    item = add(client, wav(sample=1))
    store = MediaStore(services.db, services.settings.path("media", "imports"))
    response = store.open_audio(item, None)
    file, _, digest = response
    try:
        assert add(client, wav(sample=1)) != item  # duplicate audio arriving while still open
        changed = client.put(f"{URL}/{item}/audio", content=wav(sample=2))
        assert changed.is_success and changed.json()["revision"] != digest
        assert file.read() == wav(sample=1)
    finally:
        file.close()
        store.collect(digest)
