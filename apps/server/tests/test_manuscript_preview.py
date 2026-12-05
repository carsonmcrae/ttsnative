# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Protect reusable authoring previews from duplicate storage and reader changes.

Scope: Disposable manuscript previews, Library copies and the shared audio cache.
Does NOT belong: Native playback measurements or tests against personal libraries.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ltts.container import Services
from ltts.errors import NotFoundError

_MANUSCRIPTS = "/api/manuscripts"


def _draft(client: TestClient) -> tuple[str, dict]:
    created = client.post(_MANUSCRIPTS, json={"title": "Journal d’hiver"}).json()
    path = f"{_MANUSCRIPTS}/{created['id']}"
    chapters = [{**created["chapters"][0], "text": "Une lumière **brille** au loin.\n\nA lamp at the window."}]
    response = client.put(path, json={"title": created["title"], "author": "Mira", "revision": 1, "chapters": chapters})
    assert response.status_code == 200, response.text
    return path, response.json()


def _listen(client: TestClient, path: str, draft: dict, *, chapter: bool = False) -> dict:
    params = {"authoring_preview": "true", "expected_revision": str(draft["revision"])}
    if chapter:
        params["chapter_id"] = draft["chapters"][0]["id"]
    response = client.post(path + "/read", params=params)
    assert response.status_code == 201, response.text
    return response.json()


def test_repeat_preview_shares_one_copy_and_one_generated_clip(client: TestClient, services: Services) -> None:
    path, draft = _draft(client)
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(_listen, client, path, draft) for _ in range(4)]
        copies = [future.result() for future in futures]
    assert len({copy["id"] for copy in copies}) == 1
    preview = copies[0]
    assert preview["title"].endswith(" — narration preview (rev. 2)")
    assert preview["author"] == "Mira" and preview["lastOpenedAt"] is None
    document = f"/api/documents/{preview['id']}"
    audio = client.get(document + "/segments/1/audio", params={"voice": "kokoro:alpha"})
    assert audio.status_code == 200 and audio.content.startswith(b"RIFF")
    assert client.put(document + "/progress", json={"segmentIndex": 1, "voiceId": "kokoro:alpha"}).status_code == 204
    assert _listen(client, path, draft)["id"] == preview["id"]
    repeated = client.get(document + "/segments/1/audio", params={"voice": "kokoro:alpha"})
    assert repeated.headers["X-Audio-Url"] == audio.headers["X-Audio-Url"]
    with services.db.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM document_sources").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM audio_cache").fetchone()[0] == 1


def test_preview_identity_preserves_scope_revision_and_independent_reading_copies(client: TestClient) -> None:
    path, draft = _draft(client)
    whole = _listen(client, path, draft)["id"]
    chapter = _listen(client, path, draft, chapter=True)["id"]
    reading_copies = [client.post(path + "/read").json() for _ in range(2)]
    assert all("reading copy (rev. 2)" in book["title"] for book in reading_copies)
    assert len({whole, chapter, *(book["id"] for book in reading_copies)}) == 4
    assert _listen(client, path, draft, chapter=True)["id"] == chapter
    changed = {key: draft[key] for key in ("title", "revision", "chapters")}
    response = client.put(path, json={**changed, "author": "Mira Vale"})
    assert response.status_code == 200
    updated = response.json()
    assert _listen(client, path, updated)["id"] != whole
    assert _listen(client, path, updated, chapter=True)["id"] != chapter
    assert client.post(path + "/read?expected_revision=2&authoring_preview=true").status_code == 409
    assert [book["id"] for book in client.get("/api/documents").json()].count(whole) == 1


@pytest.mark.parametrize("customization", ["reader", "bookmark", "cover"])
def test_personalized_preview_is_preserved_and_does_not_supply_authoring_playback(
    client: TestClient, services: Services, tmp_path: Path, customization: str
) -> None:
    path, draft = _draft(client)
    document_id = _listen(client, path, draft)["id"]
    address = f"/api/documents/{document_id}"
    if customization == "reader":
        assert client.get(address).status_code == 200
    elif customization == "bookmark":
        response = client.post(address + "/bookmarks", json={"segmentIndex": 0, "note": "Remember this sentence."})
        assert response.status_code == 201, response.text
    else:
        # A filesystem cover can arrive without a Reader GET, such as a cover restored from backup.
        file = tmp_path / "cover.jpg"
        file.write_bytes(b"\xff\xd8\xffTest cover")
        services.details.set_cover(document_id, file)

    replacement = _listen(client, path, draft)["id"]
    assert replacement != document_id
    assert _listen(client, path, draft)["id"] == replacement
    saved = client.get(address)
    assert saved.status_code == 200
    if customization == "bookmark":
        assert client.get(address + "/bookmarks").json()[0]["note"] == "Remember this sentence."
    if customization == "cover":
        assert saved.json()["hasCover"]


def test_preview_removed_between_lookup_and_open_is_recreated(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    path, draft = _draft(client)
    previous = _listen(client, path, draft)["id"]
    get = services.document_repo.get

    def open_document(document_id: str, *, opened: bool = True):
        if document_id == previous:
            services.document_repo.delete(document_id)
            raise NotFoundError("Removed", code="document_not_found")
        return get(document_id, opened=opened)

    monkeypatch.setattr(services.document_repo, "get", open_document)
    assert _listen(client, path, draft)["id"] != previous
