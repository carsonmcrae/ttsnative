# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify exact ignored selections through the document API, revision history and backups.

Scope: Unicode offsets, skip and restore, conflicting edits, and portable recovery.
Does NOT belong: Audio rendering details and reader UI interactions.
"""

import json
from contextlib import closing
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from httpx import Response

from conftest import FakeEngine, wait_job
from lan_support import FakeListener, paired, phone
from ltts.app import create_app
from ltts.config import Settings
from ltts.container import Services, build_services
from ltts.db import Database
from ltts.documents.ignored_text import IgnoredTextStore
from ltts.documents.ignored_text_edits import _layout, _translate, move_ignored_ranges
from ltts.documents.structures import Segment
from ltts.errors import ConflictError
from ltts.lan.policy import open_to_unpaired, refused_remotely
from ltts.recovery_portable import DATABASE
from test_document_edits import _book

VOICE = "kokoro:alpha"


def test_ignored_offsets_respect_verse_lines_sentences_and_paragraphs() -> None:
    text, starts = _layout(
        [(0, "One", "line"), (0, "Two.", "sentence"), (0, "Again.", "paragraph"), (1, "End", "section")]
    )
    assert text == "One\nTwo. Again.\n\nEnd"
    assert starts == [0, 4, 9, 17]


def _offset(text: str, index: int) -> int:
    return len(text[:index].encode("utf-16-le")) // 2


def _target(index: int, text: str, start: int, end: int) -> dict[str, Any]:
    return {"index": index, "expectedText": text, "start": _offset(text, start), "end": _offset(text, end)}


def _get(client: TestClient, book: str, section: int = 0) -> dict[str, Any]:
    result = client.get(book + "/ignored-text", params={"sectionIndex": section})
    assert result.status_code == 200, result.text
    return dict(result.json())


def _put(
    client: TestClient, book: str, *ranges: dict[str, Any], ignored: bool = True, revision: str | None = None
) -> Response:
    return client.put(
        book + "/ignored-text",
        json={
            "sectionIndex": 0,
            "expectedRevision": revision or _get(client, book)["revision"],
            "ignored": ignored,
            "ranges": ranges,
        },
    )


def _audio(client: TestClient, book: str, index: int = 0) -> Response:
    result = client.get(f"{book}/segments/{index}/audio", params={"voice": VOICE})
    assert result.status_code == 200, result.text
    return result


def _shown(client: TestClient, book: str) -> str:
    return str(client.get(book + "/sections/0").json()["segments"][0]["text"])


def test_exact_repeated_occurrence_only_changes_the_spoken_clip(
    client: TestClient, engines: dict[str, FakeEngine]
) -> None:
    text = "The book was on the bookcase beside the book."
    book = _book(client, text + "\n\nAnother sentence.")
    before = _audio(client, book)
    unrelated = _audio(client, book, 1).headers["X-Audio-Url"]
    source = client.get(book + "/document-export", params={"format": "source"}).content
    last = text.rindex("book")
    selection = _target(0, text, last, last + 4)
    update = _put(client, book, selection)
    assert update.status_code == 200, update.text
    assert update.json()["ranges"] == [{"index": 0, "start": last, "end": last + 4}]
    assert _shown(client, book) == text
    assert client.get(book + "/search", params={"q": "beside the book"}).json()["total"] == 1
    assert client.get(book + "/document-export", params={"format": "source"}).content == source
    assert _audio(client, book, 1).headers["X-Audio-Url"] == unrelated
    filtered = _audio(client, book)
    assert filtered.headers["X-Audio-Url"] != before.headers["X-Audio-Url"]
    assert engines["kokoro"].calls[-1][0] == "The book was on the bookcase beside the."
    assert client.get(book).json()["spokenWordCount"] < client.get(book).json()["wordCount"]

    job = wait_job(
        client,
        client.post(
            "/api/exports", json={"documentId": book.rsplit("/", 1)[1], "voiceId": VOICE, "format": "wav"}
        ).json()["id"],
    )
    assert job["status"] == "succeeded"
    assert len(engines["kokoro"].calls) == 3  # export reused the corrected playback cache entry
    assert _put(client, book, selection, ignored=False).json()["ranges"] == []
    assert _audio(client, book).headers["X-Audio-Url"] == before.headers["X-Audio-Url"]


def test_multi_sentence_unicode_offsets_merge_and_restore_exact_ranges(client: TestClient) -> None:
    text = "Hey 🐧, Alex!"
    book = _book(client, text + " “Take this.”")
    second = "“Take this.”"
    selections = (_target(0, text, 4, 5), _target(0, text, 5, 6), _target(1, second, 1, 5))
    origin = _get(client, book)
    valid = _put(client, book, *selections, revision=origin["revision"])
    assert valid.status_code == 200, valid.text
    assert valid.json()["ranges"] == [{"index": 0, "start": 4, "end": 7}, {"index": 1, "start": 1, "end": 5}]
    retry = _put(client, book, selections[0], revision=origin["revision"])
    assert retry.status_code == 409
    assert _put(client, book, {**selections[0], "start": 5}).json()["error"]["code"] == "invalid_ignore_range"
    assert _put(client, book, {**selections[0], "end": 999}).json()["error"]["code"] == "invalid_ignore_range"
    assert _put(client, book, {**selections[0], "expectedText": "Wrong sentence."}).status_code == 409
    assert _get(client, book) == valid.json()
    restored = _put(client, book, selections[0], ignored=False)
    assert restored.json()["ranges"] == [
        {"index": 0, "start": 6, "end": 7},
        {"index": 1, "start": 1, "end": 5},
    ]


def test_overlapping_selections_can_restore_the_middle_of_a_range(client: TestClient) -> None:
    text = "She found the missing letter."
    book = _book(client, text)
    assert _put(client, book, _target(0, text, 4, 13), _target(0, text, 10, 21)).json()["ranges"] == [
        {"index": 0, "start": 4, "end": 21},
    ]
    assert _put(client, book, _target(0, text, 9, 14), ignored=False).json()["ranges"] == [
        {"index": 0, "start": 4, "end": 9},
        {"index": 0, "start": 14, "end": 21},
    ]
    assert client.get(book + "/ignored-text", params={"sectionIndex": 99}).status_code == 404


def test_whole_skip_and_derived_skip_remain_reversible(client: TestClient, engines: dict[str, FakeEngine]) -> None:
    book = _book(client, "Quiet. Still here.")
    text = "Quiet."
    whole = _target(0, text, 0, len(text))
    part = _target(0, text, 0, len(text) - 1)
    assert _put(client, book, whole).json()["ranges"] == []
    assert client.get(book + "/styles").json()["segments"][0]["skip"] == "manual"
    assert _audio(client, book).headers["X-Audio-Duration"] == "0.020"
    assert not engines["kokoro"].calls
    assert _put(client, book, whole, ignored=False).status_code == 200
    assert client.get(book + "/styles").json()["segments"] == []
    assert _put(client, book, part).json()["ranges"] == [{"index": 0, "start": 0, "end": 5}]
    assert client.get(book + "/styles").json()["segments"][0]["skip"] == "manual"
    assert _audio(client, book).headers["X-Audio-Duration"] == "0.020"
    assert not engines["kokoro"].calls
    read = client.put(book + "/styles", json={"indexes": [0], "skip": False})
    assert read.json()["segments"] == []
    assert _get(client, book)["ranges"] == []
    # A deliberate whole-sentence skip can be removed without undoing a previous partial omission.
    partial = _target(0, text, 0, 1)
    saved = _put(client, book, partial).json()["ranges"]
    assert client.put(book + "/styles", json={"indexes": [0], "skip": True}).status_code == 200
    assert client.put(book + "/styles", json={"indexes": [0], "skip": False}).status_code == 200
    assert _get(client, book)["ranges"] == saved


def test_text_edits_rebase_and_undo_or_reject_overlapping_ranges(client: TestClient) -> None:
    text = "She found [page 12] the missing letter."
    note = "[page 12]"
    book = _book(client, text)
    start = text.index(note)
    assert _put(client, book, _target(0, text, start, start + len(note))).status_code == 200
    prefix = "At dawn, "
    edit = {"expectedVersion": 0, "sectionIndex": 0, "paragraphIndex": 0, "text": prefix + text}
    assert client.post(book + "/edits", json=edit).status_code == 200
    assert _get(client, book)["ranges"] == [
        {"index": 0, "start": start + len(prefix), "end": start + len(prefix + note)}
    ]
    assert client.post(book + "/edits/restore", json={"expectedVersion": 1, "editId": 1}).status_code == 200
    assert _get(client, book)["ranges"] == [{"index": 0, "start": start, "end": start + len(note)}]
    overlap = client.post(book + "/edits", json={**edit, "expectedVersion": 2, "text": text.replace("12", "13")})
    assert overlap.json()["error"]["code"] == "ignored_text_overlap"
    assert _shown(client, book) == text


def test_two_corrections_around_an_unchanged_ignored_sentence(client: TestClient) -> None:
    sentence = "Keep [page 12] here."
    book = _book(client, f"The old introduction. {sentence} The old ending.")
    selection = _target(1, sentence, 5, 14)
    assert _put(client, book, selection).status_code == 200

    changed = client.post(
        book + "/edits",
        json={
            "expectedVersion": 0,
            "sectionIndex": 0,
            "paragraphIndex": 0,
            "text": f"A new introduction. An extra sentence. {sentence} A different ending.",
        },
    )
    assert changed.status_code == 200, changed.text
    assert _get(client, book)["ranges"] == [{"index": 2, "start": 5, "end": 14}]
    assert client.post(book + "/edits/restore", json={"expectedVersion": 1}).status_code == 200
    assert _get(client, book)["ranges"] == [{"index": 1, "start": 5, "end": 14}]


def test_edit_after_ignored_text_does_not_move_the_selection(client: TestClient) -> None:
    before = "Read [page 12] before dusk."
    after = "Read [page 12] before dawn."
    book = _book(client, before)
    start, end = before.index("["), before.index("]") + 1
    assert _put(client, book, _target(0, before, start, end)).status_code == 200
    changed = client.post(
        book + "/edits", json={"expectedVersion": 0, "sectionIndex": 0, "paragraphIndex": 0, "text": after}
    )
    assert changed.status_code == 200, changed.text
    assert _shown(client, book) == after
    assert _get(client, book)["ranges"] == [{"index": 0, "start": start, "end": end}]


def test_rebased_omissions_cannot_converge_on_the_same_text() -> None:
    with pytest.raises(ConflictError, match="ambiguous"):
        _translate("old left and right end", "new left and right out", [(4, 8, 0), (13, 18, 1)], {0: 9, 1: 0})


@pytest.mark.parametrize(
    ("end", "expected"),
    [(11, {0: ((5, 10),)}), (22, {0: ((5, 10),), 1: ((0, 11),)})],
)
def test_omission_crossing_a_new_sentence_boundary_is_split(
    client: TestClient, services: Services, end: int, expected: dict[int, tuple[tuple[int, int], ...]]
) -> None:
    text = "Read these quiet words before dawn."
    book = _book(client, text)
    assert _put(client, book, _target(0, text, 5, end)).status_code == 200
    document = book.rsplit("/", 1)[1]
    # Equivalent text can have a new segmentation when a wrapping boundary is recalculated.
    new = [
        Segment(0, 0, 0, "paragraph", "sentence", "Read these"),
        Segment(1, 0, 0, "paragraph", "section", "quiet words before dawn."),
    ]
    with services.db.connect() as conn:
        old = conn.execute("SELECT * FROM segments WHERE document_id=?", (document,)).fetchall()
        assert move_ignored_ranges(conn, document, 0, old, new, {}) == expected


def test_repeated_annotated_sentences_survive_equivalent_paragraph_spacing(client: TestClient) -> None:
    sentence = "Keep [page 12] here."
    book = _book(client, f"Introduction. {sentence} {sentence}")
    edit = {"expectedVersion": 0, "sectionIndex": 0, "paragraphIndex": 0}
    split = client.post(book + "/edits", json={**edit, "text": f"Introduction.\n\n{sentence} {sentence}"})
    assert split.status_code == 200, split.text
    assert _put(client, book, _target(2, sentence, 5, 14)).status_code == 200

    spaced = client.post(book + "/edits", json={**edit, "expectedVersion": 1, "text": "Introduction.\n\n"})
    assert spaced.status_code == 200, spaced.text
    assert _get(client, book)["ranges"] == [{"index": 2, "start": 5, "end": 14}]
    merged = client.post(book + "/edits/restore", json={"expectedVersion": spaced.json()["version"], "editId": 1})
    assert merged.status_code == 200, merged.text
    segments = client.get(book + "/sections/0").json()["segments"]
    assert len({row["paragraphIndex"] for row in segments}) == 1
    assert _get(client, book)["ranges"] == [{"index": 2, "start": 5, "end": 14}]


def test_ambiguity_and_deletion_leave_other_ignored_ranges_intact(client: TestClient) -> None:
    repeated = "Repeat [note] here."
    other = "Read [this] too."
    book = _book(client, f"{repeated} {repeated}\n\n{other}")
    first = _target(0, repeated, 7, 13)
    second = _target(2, other, 5, 11)
    assert _put(client, book, first, second).status_code == 200

    edit = {"expectedVersion": 0, "sectionIndex": 0, "paragraphIndex": 0}
    for text in (repeated, ""):
        result = client.post(book + "/edits", json={**edit, "text": text})
        assert result.status_code == 409
        assert result.json()["error"]["code"] == "ignored_text_overlap"
    assert _get(client, book)["ranges"] == [
        {"index": 0, "start": 7, "end": 13},
        {"index": 2, "start": 5, "end": 11},
    ]
    assert _put(client, book, first, ignored=False).status_code == 200
    assert client.post(book + "/edits", json={**edit, "text": ""}).status_code == 200
    assert _shown(client, book) == other
    assert _get(client, book)["ranges"] == [{"index": 0, "start": 5, "end": 11}]


def test_combining_mark_selection_survives_app_restart_and_a_paired_client_can_restore_it(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    text = "🐧 q\u0301 rests."
    target = _target(0, text, 2, 4)
    first = build_services(settings, isolate_extraction=False, engine_factory=lambda _s, _m: [FakeEngine()])
    app = create_app(settings, services=first)
    with TestClient(app, headers={"X-LTTS-Client": "web"}) as client:
        book = _book(client, text)
        saved = _put(client, book, target)
        assert saved.status_code == 200, saved.text
        assert saved.json()["ranges"] == [{"index": 0, "start": 3, "end": 5}]
        doc = book.rsplit("/", 1)[1]
        assert first.ignored_text.for_segment(doc, 0, text) == ((2, 4),)

    reopened = build_services(settings, isolate_extraction=False, engine_factory=lambda _s, _m: [FakeEngine()])
    app = create_app(settings, services=reopened)
    with TestClient(app, headers={"X-LTTS-Client": "web"}) as client:
        monkeypatch.setattr(reopened.lan, "listener", FakeListener())
        with closing(phone(client)) as unpaired:
            assert unpaired.get(book + "/ignored-text", params={"sectionIndex": 0}).status_code == 401
        with closing(paired(client, reopened)) as device:
            assert _get(device, book)["ranges"] == saved.json()["ranges"]
            assert _shown(device, book) == text
            assert _put(device, book, target, ignored=False).json()["ranges"] == []
        assert _get(client, book)["ranges"] == []


def test_ignored_text_survives_portable_restore_and_preserves_active_export_snapshot(
    client: TestClient, services: Services
) -> None:
    text = "Stay here, Alex."
    book = _book(client, text)
    doc = book.rsplit("/", 1)[-1]
    selection = _target(0, text, 9, 15)
    assert _put(client, book, selection).status_code == 200
    archive = client.post("/api/recovery/archives", json={"scope": "essential"})
    assert archive.status_code == 201, archive.text
    restored = client.post(f"/api/recovery/archives/{archive.json()['id']}/restore-copy")
    assert restored.status_code == 201, restored.text
    saved = IgnoredTextStore(Database(Path(restored.json()["directory"]) / DATABASE))
    assert saved.export_snapshot(doc) == ({0: ((9, 15),)}, set())
    assert saved.for_segment(doc, 0, "A different sentence.") == ()
    other = _book(client, text + " Another chapter.")
    assert _put(client, other, selection, revision=_get(client, book)["revision"]).status_code == 409
    assert _get(client, other)["ranges"] == []

    with services.db.connect() as conn:
        conn.execute(
            """INSERT INTO jobs (id,kind,status,progress,message,payload_json,created_at,updated_at)
               VALUES ('pending-export','export','queued',0,'',?,'now','now')""",
            (json.dumps({"documentId": doc}),),
        )
    blocked = _put(client, book, selection, ignored=False)
    assert blocked.status_code == 409 and blocked.json()["error"]["code"] == "edit_during_export"
    path = book + "/ignored-text"
    assert not refused_remotely("GET", path) and not refused_remotely("PUT", path)
    assert not open_to_unpaired("PUT", path)
