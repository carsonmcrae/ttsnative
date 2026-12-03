# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Package a saved manuscript as a text EPUB 3 book.

Scope: Ordered XHTML chapters, a navigation document and book metadata.
Does NOT belong: Running a browser, fetching images or synchronising text to an audio export.
"""

from __future__ import annotations

import io
import uuid
from datetime import UTC, datetime
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

from ltts.exports.epub import CONTAINER, clean

_OPEN = (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="und">'
)
_STYLE = "body{line-height:1.6}pre{white-space:pre-wrap}table{border-collapse:collapse}td,th{border:1px solid}"


def _page(title: str, content: str) -> str:
    return (
        f'{_OPEN}<head><title>{clean(title)}</title><link href="style.css" rel="stylesheet"/></head>'
        f"<body>{content}</body></html>"
    )


def _package(title: str, author: str, files: list[str]) -> str:
    # The EPUB metadata date is for this generated package while the manuscript
    # keeps its separate, durable creation and edit times.
    modified = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    creator = f"<dc:creator>{clean(author)}</dc:creator>" if author else ""
    items = "".join(
        f'<item id="p{index}" href="{file}" media-type="application/xhtml+xml"/>' for index, file in enumerate(files)
    )
    spine = "".join(f'<itemref idref="p{index}"/>' for index in range(len(files)))
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">'
        '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
        f'<dc:identifier id="uid">urn:uuid:{uuid.uuid4()}</dc:identifier>'
        f"<dc:title>{clean(title)}</dc:title><dc:language>und</dc:language>{creator}"
        f'<meta property="dcterms:modified">{modified}</meta></metadata>'
        '<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
        f'<item id="css" href="style.css" media-type="text/css"/>{items}</manifest>'
        f"<spine>{spine}</spine></package>"
    )


def text_epub(title: str, author: str, chapters: list[tuple[str, str]], *, title_page: bool, contents: bool) -> bytes:
    chapter_pages = {
        f"chapter-{index}.xhtml": _page(name, f"<h1>{clean(name)}</h1>{html}")
        for index, (name, html) in enumerate(chapters, 1)
    }
    links = "".join(
        f'<li><a href="chapter-{index}.xhtml">{clean(name)}</a></li>' for index, (name, _) in enumerate(chapters, 1)
    )
    toc = f'<nav epub:type="toc"><h1>Contents</h1><ol>{links}</ol></nav>'
    front: dict[str, str] = {}
    if title_page:
        front["title.xhtml"] = _page(title, f"<h1>{clean(title)}</h1><p>{clean(author)}</p>")
    if contents:
        front["contents.xhtml"] = _page("Contents", f"<h1>Contents</h1><ol>{links}</ol>")
    pages = {**front, **chapter_pages}
    result = io.BytesIO()
    with ZipFile(result, "w", compression=ZIP_DEFLATED) as book:
        book.writestr(ZipInfo("mimetype"), "application/epub+zip", compress_type=ZIP_STORED)
        book.writestr("META-INF/container.xml", CONTAINER)
        book.writestr("OEBPS/package.opf", _package(title, author, list(pages)))
        book.writestr("OEBPS/nav.xhtml", _page("Contents", toc))
        book.writestr("OEBPS/style.css", _STYLE)
        for file, page in pages.items():
            book.writestr("OEBPS/" + file, page)
    return result.getvalue()
