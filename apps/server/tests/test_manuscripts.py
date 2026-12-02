# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the original writing desk and the files it produces.

Scope: Chapter persistence, update conflicts, structured export and ordinary reader snapshots.
Does NOT belong: Model inference or checks against personal libraries.
"""

from __future__ import annotations

import io
import json
import sqlite3
from contextlib import closing
from pathlib import Path

import docx
import pytest
from fastapi.testclient import TestClient

from ltts.common import new_id
from ltts.container import Services
from ltts.recovery_sqlite import DATABASE

PATH = "/api/manuscripts"


def _started(client: TestClient, title: str = "The Lantern") -> dict:
    saved = client.post(PATH, json={"title": title})
    assert saved.status_code == 201
    return saved.json()


def _update(item: dict, **kwargs: object) -> dict:
    return {**{key: item[key] for key in ("title", "author", "chapters", "revision")}, **kwargs}


def test_manuscript_round_trips_chapters_and_creates_an_independent_reader_copy(client: TestClient) -> None:
    assert client.get(PATH).json() == []
    item = _started(client, " The   Lantern ")
    assert item["title"] == "The Lantern"
    address = f"{PATH}/{item['id']}"
    assert client.post(address + "/read").json()["error"]["code"] == "empty_manuscript"
    chapters = [
        {"id": new_id(), "title": "Arrival", "text": "The moon **rose**.  \nA sound.\n\nA new paragraph."},
        {"id": item["chapters"][0]["id"], "title": "Leaving", "text": "Mara *left* quietly.\n\n- Lantern\n- Map"},
    ]
    changes = _update(item, author=" Mira  Vale ", chapters=chapters)
    saved = client.put(address, json=changes).json()
    assert saved["chapters"] == chapters
    assert saved["author"] == "Mira Vale"
    assert saved["revision"] == 2
    assert client.get(address).json() == saved
    assert client.get(PATH).json()[0]["chapterCount"] == 2
    assert client.put(address, json=changes).json()["error"]["code"] == "manuscript_changed"

    md = client.get(address + "/export?format=md")
    assert "filename*=UTF-8''The%20Lantern.md" in md.headers["content-disposition"]
    assert md.text == "# The Lantern\n\nMira Vale\n\n## Arrival\n\n" + chapters[0]["text"] + (
        "\n\n## Leaving\n\n" + chapters[1]["text"] + "\n"
    )
    word = docx.Document(io.BytesIO(client.get(address + "/export?format=docx").content))
    paragraphs = word.paragraphs
    assert [p.text for p in paragraphs if p.style.name == "Heading 1"] == ["The Lantern", "Arrival", "Leaving"]
    assert [p.text for p in paragraphs if p.style.name == "List Bullet"] == ["Lantern", "Map"]
    assert any(run.bold and run.text == "rose" for p in paragraphs for run in p.runs)
    assert any(run.italic and run.text == "left" for p in paragraphs for run in p.runs)

    reading = client.post(address + "/read")
    assert reading.status_code == 201, reading.text
    snapshot = reading.json()
    assert snapshot["title"] == "The Lantern" and snapshot["author"] == "Mira Vale"
    assert [chapter["title"] for chapter in snapshot["sections"]] == ["Arrival", "Leaving"]
    chapters[0]["text"] = "A different paragraph."
    assert client.put(address, json=_update(saved, chapters=chapters)).status_code == 200
    assert client.get(f"/api/documents/{snapshot['id']}").status_code == 200


def test_saved_manuscript_is_recoverable_without_changing_current_draft(client: TestClient) -> None:
    item = _started(client)
    address = f"{PATH}/{item['id']}"
    original = [{**item["chapters"][0], "text": "Before the edits."}]
    saved = client.put(address, json=_update(item, chapters=original))
    assert saved.status_code == 200

    route = "/api/recovery/archives"
    backup = client.post(route, json={"scope": "complete"})
    assert backup.status_code == 201, backup.text
    newer = [{**original[0], "text": "After the edits."}]
    assert client.put(address, json=_update(saved.json(), chapters=newer)).status_code == 200

    restored = client.post(f"{route}/{backup.json()['id']}/restore-copy")
    assert restored.status_code == 201, restored.text
    with closing(sqlite3.connect(Path(restored.json()["directory"]) / DATABASE)) as db:
        stored = db.execute("SELECT chapters FROM manuscripts WHERE id = ?", (item["id"],)).fetchone()
    assert json.loads(stored[0]) == original
    assert client.get(address).json()["chapters"] == newer


def test_word_handles_disabled_html_markup_and_plain_chapters(client: TestClient) -> None:
    item = _started(client, "Maps & *Paths*")
    address = f"{PATH}/{item['id']}"
    text = "### Landmarks\n\n1. Lake\n2. Hill\n\n[`Notes`](#notes) with a \u0008 mark.\n\n```txt\nSafe text\n```"
    chapters = [{**item["chapters"][0], "text": text}]
    assert client.put(address, json=_update(item, chapters=chapters)).status_code == 200
    word = docx.Document(io.BytesIO(client.get(address + "/export").content))
    assert [p.text for p in word.paragraphs if p.style.name == "List Number"] == ["Lake", "Hill"]
    assert {"Landmarks", "Notes with a  mark.", "Safe text"} <= {p.text for p in word.paragraphs}
    assert "# Maps & \\*Paths\\*" in client.get(address + "/export?format=md").text
    reading = client.post(address + "/read")
    assert reading.status_code == 201
    assert reading.json()["author"] is None


def test_manuscript_creation_limit_is_checked_before_writing(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("ltts.manuscripts._TABLE_LIMIT", 1)
    _started(client)
    assert client.post(PATH, json={"title": "Another draft"}).json()["error"]["code"] == "manuscript_limit"


def test_bad_or_unknown_manuscript_updates_are_rejected(client: TestClient, services: Services) -> None:
    assert client.post(PATH, json={"title": "   "}).status_code == 422
    item = _started(client)
    address = f"{PATH}/{item['id']}"
    assert client.get(f"{PATH}/{new_id()}").status_code == 404
    assert client.get(f"{PATH}/invalid-id").status_code == 422
    chapter = item["chapters"][0]
    assert (
        client.put(address, json=_update(item, chapters=[chapter, chapter])).json()["error"]["code"]
        == "duplicate_chapter"
    )
    assert client.put(address, json=_update(item, chapters=[])).status_code == 422
    # The limit is shared with other document APIs and enforced again on the server.
    services.settings.max_text_chars = 1_000
    assert (
        client.put(address, json=_update(item, chapters=[{**chapter, "text": "x" * 1001}])).json()["error"]["code"]
        == "manuscript_text_limit"
    )


@pytest.mark.parametrize("operation", ["get", "post"])
def test_ignores_remote_requests(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    operation: str,
) -> None:
    monkeypatch.setattr("ltts.manuscripts.local_peer", lambda *_: False)
    response = client.request(operation.upper(), PATH, json={"title": "A remote draft"})
    assert response.json()["error"]["code"] == "not_allowed_remotely"
