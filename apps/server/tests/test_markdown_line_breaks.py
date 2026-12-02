# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Tests that a Markdown file keeps its line breaks when it is shown and read aloud.

Scope: A single newline, two trailing spaces and a trailing backslash each end a line inside their
paragraph (``line_break``); a blank line still starts a new paragraph; headings stay on one line; a line
that has no readable text leaves no dangling break; the segmenter gives broken lines the ``line``
boundary and one paragraph number, and an uploaded ``.md`` file reads back that way.
Does NOT belong: Markdown structure, links and code blocks (test_extractors.py) or the HTML ``<br>``
handling this mirrors (test_verse_lines.py).
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from ltts.documents.extract_markdown import markdown_to_extraction
from ltts.documents.segmenter import segment_extraction
from ltts.documents.structures import Extraction


def lines_of(extraction: Extraction) -> list[tuple[str, bool]]:
    return [(block.text, block.line_break) for section in extraction.sections for block in section.blocks]


@pytest.mark.parametrize(
    "source",
    [
        "First line\nSecond line",  # a single newline
        "First line  \nSecond line",  # two trailing spaces
        "First line\\\nSecond line",  # a trailing backslash
    ],
)
def test_every_kind_of_line_break_ends_a_line_inside_its_paragraph(source: str) -> None:
    assert lines_of(markdown_to_extraction(source, "Doc")) == [("First line", True), ("Second line", False)]


def test_a_blank_line_still_starts_a_new_paragraph() -> None:
    source = "One\nTwo\n\nThree\n\nFour  \nFive"
    assert lines_of(markdown_to_extraction(source, "Doc")) == [
        ("One", True),
        ("Two", False),
        ("Three", False),
        ("Four", True),
        ("Five", False),
    ]


def test_list_items_and_quotes_keep_their_own_lines() -> None:
    source = "- a\n  b\n- c\n\n> q1\n> q2"
    assert lines_of(markdown_to_extraction(source, "Doc")) == [
        ("a", True),
        ("b", False),
        ("c", False),
        ("q1", True),
        ("q2", False),
    ]


def test_a_heading_is_never_split_into_lines() -> None:
    result = markdown_to_extraction("Long\ntitle\n=====\n\nBody", None)
    assert lines_of(result) == [("Long title", False), ("Body", False)]


def test_a_line_without_readable_text_leaves_no_dangling_break() -> None:
    assert lines_of(markdown_to_extraction("Text\n![](x.png)", "Doc")) == [("Text", False)]
    assert lines_of(markdown_to_extraction("![](x.png)\nText", "Doc")) == [("Text", False)]


def test_broken_lines_share_a_paragraph_and_get_the_line_boundary() -> None:
    extraction = markdown_to_extraction("One\nTwo\n\nThree", "Doc")
    segments, _ = segment_extraction(extraction)
    assert [(s.paragraph_index, s.boundary, s.text) for s in segments] == [
        (0, "line", "One"),
        (0, "paragraph", "Two"),
        (1, "section", "Three"),
    ]


def test_an_uploaded_markdown_file_keeps_its_lines_in_the_reader(client: TestClient) -> None:
    content = b"Roses are red  \nViolets are blue\n\nA new paragraph."
    response = client.post("/api/documents/upload", params={"filename": "poem.md"}, content=content)
    assert response.status_code == 201, response.text
    doc_id = response.json()["id"]
    segments = client.get(f"/api/documents/{doc_id}/sections/0").json()["segments"]
    assert [(s["paragraphIndex"], s["boundary"], s["text"]) for s in segments] == [
        (0, "line", "Roses are red"),
        (0, "paragraph", "Violets are blue"),
        (1, "section", "A new paragraph."),
    ]
