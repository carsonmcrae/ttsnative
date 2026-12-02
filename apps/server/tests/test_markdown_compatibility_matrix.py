# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Certify the Markdown dialect the reader actually imports.

Scope: Hard and soft breaks, ordinary formatting, unsupported extensions, long previews and
byte-for-byte source downloads across an explicit saved and re-imported revision.
Does NOT belong: Browser visual editing or voice quality comparisons.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from ltts.documents.extract_markdown import markdown_to_extraction


@pytest.mark.parametrize(
    ("source", "expected"),
    [
        ("One.\r\nTwo.  \nThree.\\\r\nFour.\n\nFive.", [
            ("One.", True), ("Two.", True), ("Three.", True), ("Four.", False), ("Five.", False)
        ]),
        ("# Title\n\n## Next\n\n### Lower\n\nA **word** and *another*.", [
            ("Title", False), ("Next", False), ("Lower", False), ("A word and another.", False)
        ]),
        ("- Top\r\n  - Nested\n- Last.\n\n1. First\n2. Second", [
            ("Top", False), ("Nested", False), ("Last.", False), ("First", False), ("Second", False)
        ]),
        ("> Quote.\n> Continues.\n\n[Label](https://example.invalid) and ![alt text](image.png)", [
            ("Quote.", True), ("Continues.", False), ("Label and alt text", False)
        ]),
        ("| X | Y |\n| --- | --- |\n| Café | 另一行 |", [
            ("| X | Y |", True), ("| --- | --- |", True), ("| Café | 另一行 |", False)
        ]),
        ("Before\n\n```js\nprivate_code()\n```\n\n---\n\nAfter", [
            ("Before", False), ("(A code block is omitted here.)", False), ("After", False)
        ]),
        ("Escaped \\*literal\\* and &amp; and Café.\n\nMalformed [link destination", [
            ("Escaped *literal* and & and Café.", False), ("Malformed [link destination", False)
        ]),
        ("---\nauthor: Nia\n---\n\n# Chapter\n\nProse", [
            ("author: Nia", False), ("Chapter", False), ("Prose", False)
        ]),
        ("<b>Literal HTML</b> and [unsafe link](javascript:void(0)).", [
            ("<b>Literal HTML</b> and [unsafe link](javascript:void(0)).", False)
        ]),
    ],
)  # fmt: skip
def test_reader_markdown_dialect(source: str, expected: list[tuple[str, bool]]) -> None:
    result = markdown_to_extraction(source, "Test")
    assert [(block.text, block.line_break) for section in result.sections for block in section.blocks] == expected


def test_long_source_survives_preview_import_download_and_reimport(loopback_client: TestClient) -> None:
    original = (
        "# First\r\n\r\nA **word**.  \nLine two.\r\n\r\n"
        + "".join(f"Journal note {number}.\r\n\r\n" for number in range(125))
        + "\r\n## Last chapter\n\nVisible at the end."
    ).encode("utf-8-sig")
    endpoint = "/api/documents"
    preview = loopback_client.post(
        endpoint + "/markdown-preview", params={"filename": "original.Markdown"}, content=original
    )
    assert preview.status_code == 200, preview.text
    draft = preview.json()
    assert draft["reading"]["truncated"]
    assert draft["reading"]["blocks"][1]["text"] == "A word.\nLine two."
    assert draft["text"].endswith("Visible at the end.")
    saved = loopback_client.post(endpoint + "/markdown-preview/commit", json={"previewId": draft["id"]})
    assert saved.status_code == 201, saved.text
    document = endpoint + "/" + saved.json()["id"]
    download = loopback_client.get(document + "/document-export", params={"format": "source"})
    assert download.content == original
    imported = loopback_client.post(
        endpoint + "/upload", params={"filename": "round-trip.md"}, content=download.content
    )
    assert imported.status_code == 201, imported.text
    assert imported.json()["sections"] == saved.json()["sections"]
    last = loopback_client.get(f"{endpoint}/{imported.json()['id']}/sections/1")
    assert last.json()["segments"][-1]["text"] == "Visible at the end."
