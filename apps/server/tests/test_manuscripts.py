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
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile

import docx
import pytest
from defusedxml import ElementTree
from fastapi.testclient import TestClient

from conftest import wait_job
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


def test_delete_requires_current_revision_and_keeps_independent_reading_copy(client: TestClient) -> None:
    item = _started(client)
    address = f"{PATH}/{item['id']}"
    chapter = {**item["chapters"][0], "text": "The lantern flickered."}
    revision = client.put(address, json=_update(item, chapters=[chapter])).json()["revision"]
    copy = client.post(address + "/read").json()["id"]
    assert client.delete(address, params={"expected_revision": item["revision"]}).status_code == 409
    assert client.delete(address, params={"expected_revision": revision}).status_code == 204
    assert client.get(address).status_code == 404
    assert client.get(PATH).json() == []
    assert client.get(f"/api/documents/{copy}").status_code == 200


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
    assert snapshot["title"] == f"The Lantern — reading copy (rev. {saved['revision']})"
    assert snapshot["author"] == "Mira Vale"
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
    checkpoint = [{**original[0], "text": "At the backup."}]
    saved = client.put(address, json=_update(saved.json(), chapters=checkpoint))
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
        revision = db.execute(
            "SELECT b.text FROM manuscript_revision_chapters r JOIN manuscript_chapter_bodies b "
            "ON b.manuscript_id=r.manuscript_id AND b.digest=r.body_digest WHERE r.manuscript_id=? AND r.revision=2",
            (item["id"],),
        ).fetchone()
        assert revision[0] == "Before the edits."
    assert json.loads(stored[0]) == checkpoint
    assert client.get(address).json()["chapters"] == newer


def test_composer_previews_only_the_requested_saved_chapter(client: TestClient) -> None:
    item = _started(client)
    address = f"{PATH}/{item['id']}"
    chapter = item["chapters"][0]
    second = {"id": new_id(), "title": "At dusk", "text": "We met by the **red bridge**."}
    saved = client.put(address, json=_update(item, chapters=[chapter, second]))
    assert saved.status_code == 200
    assert client.post(address + "/read", params={"expected_revision": 1}).status_code == 409
    assert client.post(address + "/read", params={"chapter_id": new_id()}).status_code == 404
    assert client.post(address + "/read", params={"chapter_id": chapter["id"]}).json()["error"]["code"] == (
        "empty_manuscript"
    )

    response = client.post(address + "/read", params={"expected_revision": 2, "chapter_id": second["id"]})
    assert response.status_code == 201, response.text
    copy = response.json()
    assert copy["title"] == "The Lantern — At dusk — reading copy (rev. 2)"
    assert [entry["title"] for entry in copy["sections"]] == ["At dusk"]
    details = client.get(f"/api/documents/{copy['id']}/sections/0").json()
    assert any(segment["text"] == "We met by the red bridge." for segment in details["segments"])
    audio = client.get(f"/api/documents/{copy['id']}/segments/0/audio", params={"voice": "kokoro:alpha"})
    assert audio.status_code == 200 and audio.content.startswith(b"RIFF")
    queued = client.post("/api/exports", json={"documentId": copy["id"], "voiceId": "kokoro:alpha", "format": "wav"})
    assert queued.status_code == 202
    job = wait_job(client, queued.json()["id"])
    assert job["status"] == "succeeded", job
    exported = client.get(f"/api/exports/{job['id']}/download")
    assert exported.status_code == 200 and exported.content.startswith(b"RIFF")
    assert client.get(address).json() == saved.json()


def test_saved_revisions_can_be_compared_and_restored_without_dropping_current(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    moments = iter(f"2026-12-02T19:00:0{index}+00:00" for index in range(4))
    monkeypatch.setattr("ltts.manuscripts.manuscript_saved_at", lambda: next(moments))
    item = _started(client)
    address = f"{PATH}/{item['id']}"
    assert item["createdAt"] == item["updatedAt"] and not item["createdAtInferred"]
    assert (item["chapterCount"], item["wordCount"]) == (1, 0)
    chapters = [
        {**item["chapters"][0], "title": "The news", "text": "A **word**.\nA [link](https://example.invalid)."},
        {"id": new_id(), "title": "Arrival", "text": "Bienvenue."},
    ]
    first = client.put(address, json=_update(item, chapters=chapters)).json()
    assert (first["revision"], first["chapterCount"], first["wordCount"]) == (2, 2, 5)
    assert first["updatedAt"] > first["createdAt"] == item["createdAt"]
    assert client.put(address, json=_update(first)).json() == first  # an autosave retry adds no revision
    second = client.put(address, json=_update(first, title="Morning draft", chapters=chapters[1:])).json()
    history = address + "/revisions"
    assert [(row["revision"], row["reason"]) for row in client.get(history).json()] == [
        (3, "saved"),
        (2, "saved"),
        (1, "created"),
    ]
    assert client.get(history + "/2").json() == first
    assert client.get(history + "/3").json() == second
    assert client.get(history + "/4").json()["error"]["code"] == "manuscript_revision_missing"
    assert client.post(history + "/2/restore", json={"expectedRevision": 2}).json()["error"]["code"] == (
        "manuscript_changed"
    )
    assert client.post(history + "/0/restore", json={"expectedRevision": 3}).status_code == 422
    assert client.post(history + "/3/restore", json={"expectedRevision": 3}).json() == second
    restored = client.post(history + "/2/restore", json={"expectedRevision": 3}).json()
    assert restored["revision"] == 4 and restored["chapters"] == chapters and restored["wordCount"] == 5
    assert client.get(history + "/3").json() == second
    assert client.get(history).json()[0]["reason"] == "restored"
    assert client.get(PATH).json()[0] == {key: value for key, value in restored.items() if key != "chapters"}


def test_history_deduplicates_chapter_bodies_and_prunes_old_versions(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("ltts.manuscript_history.HISTORY_COUNT", 3)
    item = _started(client)
    address = f"{PATH}/{item['id']}"
    shared = {**item["chapters"][0], "text": "A chapter kept across versions."}
    first = client.put(address, json=_update(item, chapters=[shared])).json()
    second = client.put(address, json=_update(first, title="New headline")).json()
    third = client.put(address, json=_update(second, author="Uma")).json()
    with services.db.connect() as db:
        assert db.execute("SELECT COUNT(*) FROM manuscript_chapter_bodies").fetchone()[0] == 1
        assert db.execute("SELECT COUNT(*) FROM manuscript_revision_chapters").fetchone()[0] == 2
    history = address + "/revisions"
    assert [row["revision"] for row in client.get(history).json()] == [4, 3, 2]
    assert client.get(history + "/1").status_code == 404

    monkeypatch.setattr("ltts.manuscript_history.HISTORY_BYTES", 0)
    # The maximum historical byte target cannot discard the revision just replaced.
    newest = client.put(address, json=_update(third, chapters=[{**shared, "text": "New chapter."}])).json()
    assert [row["revision"] for row in client.get(history).json()] == [newest["revision"], third["revision"]]
    assert client.get(history + "/4").json()["chapters"] == [shared]


def test_simultaneous_edits_share_one_revision_and_failed_write_leaves_no_history(
    client: TestClient, services: Services
) -> None:
    item = _started(client)
    address = f"{PATH}/{item['id']}"
    with ThreadPoolExecutor(max_workers=2) as pool:
        writes = [
            pool.submit(client.put, address, json=_update(item, title=title))
            for title in ("First window", "Second window")
        ]
        assert sorted(write.result().status_code for write in writes) == [200, 409]
    current = client.get(address).json()
    assert current["revision"] == 2 and current["title"] in {"First window", "Second window"}
    history = address + "/revisions"
    assert [version["revision"] for version in client.get(history).json()] == [2, 1]

    with services.db.connect() as db:
        db.execute(
            "CREATE TRIGGER reject_manuscript_write BEFORE UPDATE ON manuscripts "
            "BEGIN SELECT RAISE(ABORT, 'simulated failed update'); END"
        )
    with pytest.raises(sqlite3.IntegrityError, match="simulated failed update"):
        client.put(address, json=_update(current, title="Failed window"))
    assert client.get(address).json() == current
    assert [version["revision"] for version in client.get(history).json()] == [2, 1]
    with services.db.connect() as db:
        assert db.execute("SELECT revision FROM manuscript_revisions ORDER BY revision").fetchall()[0][0] == 1
        assert db.execute("SELECT COUNT(*) FROM manuscript_revisions").fetchone()[0] == 1


def test_reads_an_existing_draft_and_saves_its_first_real_history(client: TestClient, services: Services) -> None:
    item = _started(client)
    text = "A draft from before recorded history."
    chapters = [{**item["chapters"][0], "text": text}]
    with services.db.connect() as db:
        db.execute(
            "UPDATE manuscripts SET chapters=?, revision=6, created_at_inferred=1, word_count=NULL, "
            "revision_reason='saved' WHERE id=?",
            (json.dumps(chapters), item["id"]),
        )
    assert client.get(PATH).json()[0]["wordCount"] == 6
    assert client.get(PATH).json()[0]["createdAtInferred"]
    address = f"{PATH}/{item['id']}"
    active = client.get(address).json()
    assert active["wordCount"] == 6 and active["chapterCount"] == 1
    assert [revision["revision"] for revision in client.get(address + "/revisions").json()] == [6]
    assert client.put(address, json=_update(active, title="After history")).json()["revision"] == 7
    assert client.get(address + "/revisions/6").json() == active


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


def test_downloads_latest_saved_chapters_as_safe_html_text_and_word(client: TestClient) -> None:
    item = _started(client, "Café & Harbor")
    address = f"{PATH}/{item['id']}"
    text = (
        "### A heading\n\nA **bright** light.  \nUne *ligne*.\n\n"
        "- First\n  - Nested\n- Last\n\n"
        "| Left | Right |\n| --- | --- |\n| One | Two |\n\n"
        "A ![lantern photo](https://private.invalid/fire.png) and [a link](https://example.invalid).\n\n"
        "<script>alert('Raw HTML remains text')</script>"
    )
    chapters = [{**item["chapters"][0], "title": "Outward", "text": text}, {
        "id": new_id(), "title": "Return", "text": "新しい章。"
    }]  # fmt: skip
    saved = client.put(address, json=_update(item, author="Mira Vale", chapters=chapters)).json()
    assert saved["revision"] == 2
    options = {"title_page": "false", "chapter_breaks": "false", "include_author": "false", "contents": "true"}
    html = client.get(address + "/export", params={"format": "html", **options})
    assert html.status_code == 200, html.text
    assert html.headers["content-type"].startswith("text/html")
    assert "<title>Café &amp; Harbor</title>" in html.text
    assert "<strong>bright</strong> light.<br />" in html.text
    assert "<em>ligne</em>" in html.text and "<table>" in html.text
    assert 'href="#chapter-1">Outward' in html.text and 'href="#chapter-2">Return' in html.text
    assert html.text.index('id="chapter-1"') < html.text.index('id="chapter-2"')
    assert "&lt;script&gt;" in html.text and "<script>" not in html.text
    assert "lantern photo" in html.text and "private.invalid" not in html.text
    assert 'href="https://example.invalid"' in html.text
    assert "chapter+.chapter" not in html.text and "Mira Vale" not in html.text
    printed = client.get(address + "/export", params={"format": "html"})
    assert "chapter+.chapter" in printed.text and '<header class="cover">' in printed.text

    txt = client.get(address + "/export", params={"format": "txt", **options})
    assert txt.headers["content-type"].startswith("text/plain")
    assert txt.text.startswith("Contents\n\n- Outward\n\n- Return")
    assert "A bright light.\nUne ligne." in txt.text and "  - Nested" in txt.text
    assert "One; Two" in txt.text and "新しい章。" in txt.text
    assert "**bright**" not in txt.text
    no_cover = client.get(address + "/export?format=txt&title_page=false")
    assert no_cover.text.startswith("Mira Vale\n\nOutward")
    assert client.get(address + "/export?format=txt").text.startswith("Café & Harbor\n\nMira Vale")

    docx_response = client.get(address + "/export", params={"format": "docx", **options})
    word = docx.Document(io.BytesIO(docx_response.content))
    assert word.core_properties.title == "Café & Harbor" and word.core_properties.author == ""
    assert (word.paragraphs[0].text, word.paragraphs[0].style.name) == ("Contents", "Heading 1")
    assert next(p for p in word.paragraphs if p.text == "A heading").style.name == "Heading 3"
    nested = next(p for p in word.paragraphs if p.text == "Nested")
    assert nested.style.name == "List Bullet 2"
    assert not any(p.paragraph_format.page_break_before for p in word.paragraphs)
    assert [cell.text for cell in word.tables[0].rows[1].cells] == ["One", "Two"]
    with_cover = docx.Document(io.BytesIO(client.get(address + "/export?chapter_breaks=false").content))
    assert with_cover.core_properties.author == "Mira Vale"
    breaks = [p.text for p in with_cover.paragraphs if p.paragraph_format.page_break_before]
    assert breaks == ["Outward"]
    assert client.get(address + "/export?format=pdf").status_code == 422

    markdown = client.get(address + "/export", params={"format": "md", **options})
    assert "# Outward\n\n" + text in markdown.text
    assert markdown.text.startswith("## Contents\n\n- Outward\n- Return")
    assert "Mira Vale" not in markdown.text


@pytest.mark.parametrize("front", [True, False])
def test_downloaded_epub_is_readable_unicode_and_reimports_in_chapter_order(client: TestClient, front: bool) -> None:
    item = _started(client, "Étoile & Waves")
    address = f"{PATH}/{item['id']}"
    chapters = [{**item["chapters"][0], "title": "Écoute", "text": "Au **revoir**.  \nÇa ira."}, {
        "id": new_id(), "title": "Home", "text": "The tide turned."
    }]  # fmt: skip
    assert client.put(address, json=_update(item, author="Mira Vale", chapters=chapters)).status_code == 200
    response = client.get(
        address + "/export",
        params={"format": "epub", "title_page": str(front), "contents": str(front), "include_author": str(front)},
    )
    assert response.status_code == 200, response.text if response.status_code != 200 else ""
    assert response.headers["content-type"] == "application/epub+zip"
    with ZipFile(io.BytesIO(response.content)) as book:
        assert book.infolist()[0].filename == "mimetype" and book.infolist()[0].compress_type == ZIP_STORED
        assert book.read("mimetype") == b"application/epub+zip"
        for member in book.namelist():
            if member.endswith((".xhtml", ".opf", ".xml")):
                ElementTree.fromstring(book.read(member))
        package = book.read("OEBPS/package.opf").decode()
        assert ("Mira Vale" in package) is front
        assert ("OEBPS/title.xhtml" in book.namelist()) is front
        assert ("OEBPS/contents.xhtml" in book.namelist()) is front
        chapter = book.read("OEBPS/chapter-1.xhtml").decode()
        assert "<strong>revoir</strong>.  <br />" in chapter or "<strong>revoir</strong>.<br />" in chapter
        assert "Ça ira." in chapter
    uploaded = client.post(
        "/api/documents/upload",
        params={"filename": "sample.epub"},
        content=response.content,
        headers={"content-type": "application/epub+zip"},
    )
    assert uploaded.status_code == 201, uploaded.text
    assert [section["title"] for section in uploaded.json()["sections"]][-2:] == ["Écoute", "Home"]


def test_authored_indent_survives_reading_copy_and_download_round_trips(client: TestClient) -> None:
    item = _started(client)
    address = f"{PATH}/{item['id']}"
    source = "\u2003A **quiet** beginning.\n\nThe end."
    chapters = [{**item["chapters"][0], "text": source}]
    assert client.put(address, json=_update(item, chapters=chapters)).status_code == 200
    assert client.get(address).json()["chapters"][0]["text"] == source

    def check_import(result: dict) -> None:
        prose = {}
        for section, _ in enumerate(result["sections"]):
            response = client.get(f"/api/documents/{result['id']}/sections/{section}")
            assert response.status_code == 200, response.text
            prose.update({part["text"]: part for part in response.json()["segments"]})
        assert prose["A quiet beginning."]["indentation"] == "indent"
        assert prose["The end."]["indentation"] is None

    reading = client.post(address + "/read")
    assert reading.status_code == 201, reading.text
    check_import(reading.json())
    for extension in ("md", "txt", "html", "docx", "epub"):
        exported = client.get(address + "/export", params={"format": extension})
        assert exported.status_code == 200
        uploaded = client.post(
            "/api/documents/upload", params={"filename": f"edited.{extension}"}, content=exported.content
        )
        assert uploaded.status_code == 201, (extension, uploaded.text)
        check_import(uploaded.json())


def test_manuscript_creation_limit_is_checked_before_writing(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("ltts.manuscript_store._TABLE_LIMIT", 1)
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
