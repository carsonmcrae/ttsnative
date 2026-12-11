# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Regress authentic print-page text in uploaded markup formats.

Scope: Explicit Digital Publishing ARIA and EPUB semantics and preservation of ordinary text.
Does NOT belong: Reader UI, EPUB manifests or toggling saved page cleanup preferences.
"""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from book_builders import LIMITS, MobiSpec, make_mobi, write
from builders import make_epub
from ltts.documents.extractors import extract
from ltts.documents.html_text import html_to_blocks
from ltts.documents.structures import DocumentType
from test_document_cleanup_api import skips

_BODY = """
    <header role="doc-pageheader"><p>Running title<span hidden>hidden</span></p></header>
    <main><article><header><h2>Running title</h2></header>
    <p>He walked <span role="doc-pagebreak" aria-label="Page three">3</span>to the shore.</p>
    <p>The number 3 stays here.</p>
    <span role="doc-pagebreak" aria-label="Page four"></span>
    <span hidden="hidden" role="doc-pagebreak">5</span>
    <p role="doc-pagebreak">An accidentally marked paragraph still reads.</p>
    </article></main>
    <footer role="doc-pagefooter"><div>By the sea.<br/>October.</div><script>Not visible</script></footer>
"""


def _fixture(file_type: DocumentType) -> bytes:
    html = f"<html><body>{_BODY}</body></html>".encode()
    if file_type is DocumentType.EPUB:
        return make_epub([("Book", _BODY)])
    if file_type is DocumentType.MOBI:
        return make_mobi(MobiSpec(html=html))
    return html


@pytest.mark.parametrize("file_type", [DocumentType.HTML, DocumentType.EPUB, DocumentType.MOBI])
def test_marked_page_text_is_distinct_from_prose(tmp_path: Path, file_type: DocumentType) -> None:
    book = extract(write(tmp_path, f"book.{file_type}", _fixture(file_type)), file_type, "book", LIMITS)
    blocks = [block for section in book.sections for block in section.blocks]
    assert [(block.text, block.furniture) for block in blocks if block.furniture] == [
        ("Running title", "header"),
        ("3", "page_number"),
        ("By the sea. October.", "footer"),
    ]
    assert {block.text for block in blocks if not block.furniture} >= {
        "Running title",
        "He walked to the shore.",
        "The number 3 stays here.",
        "An accidentally marked paragraph still reads.",
    }
    assert all(block.text not in {"Page three", "Page four", "4", "5"} for block in blocks)


def test_epub_pagebreak_uses_visible_text_and_leaves_ordinary_landmarks(tmp_path: Path) -> None:
    body = """<section xmlns:epub="http://www.idpf.org/2007/ops">
    <header>Chapter introduction.</header><p><span epub:type="pagebreak" title="13">xii</span>Content.</p>
    <span epub:type="pagebreak" title="xiii"/><footer>Editorial notes.</footer>
    </section>"""
    book = extract(write(tmp_path, "pages.epub", make_epub([("Book", body)])), DocumentType.EPUB, None, LIMITS)
    assert [(block.text, block.furniture) for block in book.sections[0].blocks] == [
        ("Book", None),
        ("Chapter introduction.", None),
        ("xii", "page_number"),
        ("Content.", None),
        ("Editorial notes.", None),
    ]


def test_malformed_and_hidden_html_markers_do_not_take_over_body_text(tmp_path: Path) -> None:
    data = b"""<html><body><main><p>Before <span role="doc-pagebreak">several words.</p>
    <section hidden><header role="doc-pageheader">Hidden title.</header></section>
    <p>After it.</p><span role="doc-pagebreak">some remaining text</main></body></html>"""
    book = extract(write(tmp_path, "partial.html", data), DocumentType.HTML, None, LIMITS)
    assert [(block.text, block.furniture) for block in book.sections[0].blocks] == [
        ("Before several words.", None),
        ("After it.", None),
        ("some remaining text", None),
    ]


def test_overdeep_and_unclosed_marker_text_stays_available() -> None:
    overdeep = '<header role="doc-pageheader">Readable ' + "<span>" * 130 + "body text."
    unclosed = '<p>Ordinary <span role="doc-pagebreak">line of text.'
    assert [(block.text, block.furniture) for block in html_to_blocks(overdeep)] == [("Readable body text.", None)]
    assert [(block.text, block.furniture) for block in html_to_blocks(unclosed)] == [("Ordinary line of text.", None)]


def test_skipped_markup_cannot_leak_emphasis_into_the_text_that_follows() -> None:
    blocks = html_to_blocks("<p><strong>Visible</strong><svg><em>private</em></svg> plain</em> text.</p>")
    assert [block.text for block in blocks] == ["Visible plain text."]
    assert blocks == html_to_blocks("<p><strong>Visible</strong> plain text.</p>")


@pytest.mark.parametrize("file_type", [DocumentType.HTML, DocumentType.EPUB, DocumentType.MOBI])
def test_upload_and_toggle_real_page_markers(client: TestClient, file_type: DocumentType) -> None:
    upload = client.post("/api/documents/upload", params={"filename": f"book.{file_type}"}, content=_fixture(file_type))
    assert upload.status_code == 201, upload.text
    book = upload.json()["id"]
    status = f"/api/documents/{book}/page-cleanup"
    settings = client.get(status)
    assert settings.status_code == 200, settings.text
    assert settings.json()["available"] is True
    assert settings.json()["enabled"] is True
    assert settings.json()["canMatchPhrases"] is False
    initially_skipped = skips(client, book)
    assert list(initially_skipped.values()) == ["header", "page_number", "footer", "footer"]
    assert client.put(status, json={"enabled": False, "phrases": []}).json()["enabled"] is False
    assert skips(client, book) == {}
    assert client.put(status, json={"enabled": True, "phrases": []}).json()["enabled"] is True
    assert skips(client, book) == initially_skipped
