# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Preserve explicitly marked print-page text in HTML-based books.

Scope: Digital Publishing ARIA page roles and the EPUB pagebreak semantic.
Does NOT belong: Inferring print margins from HTML landmarks, rendering CSS, or preference storage.
"""

from __future__ import annotations

import re
from html.parser import HTMLParser

from ltts.documents.normalize import clean_inline
from ltts.documents.structures import Furniture

Attributes = list[tuple[str, str | None]]
_ROLES: dict[str, Furniture] = {
    "doc-pageheader": "header",
    "doc-pagefooter": "footer",
    "doc-pagebreak": "page_number",
}
_NON_TEXT = {"head", "script", "style", "template", "noscript", "svg", "math", "rt", "rp"}
_VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
_BOUNDARY = {
    "article",
    "aside",
    "blockquote",
    "body",
    "br",
    "div",
    "footer",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "header",
    "html",
    "li",
    "main",
    "p",
    "section",
    "td",
    "tr",
}
_PAGE_LABEL = re.compile(r"(?:page\s+)?(?:\d+(?:[.-]\d+)?|[ivxlcdm]+)", re.IGNORECASE)
_MAX_MARKER_DEPTH = 128


def is_hidden(tag: str, values: dict[str, str | None]) -> bool:
    style = (values.get("style") or "").lower().replace(" ", "")
    return (
        "hidden" in values
        or (values.get("aria-hidden") or "").strip().lower() == "true"
        or "display:none" in style
        or "visibility:hidden" in style
        or (tag == "dialog" and "open" not in values)
    )


class _PageMarker:
    def __init__(self, tag: str, kind: Furniture, *, hidden: bool) -> None:
        self.kind = kind
        self.frames = [(tag, hidden)]
        self.parts: list[str] = []

    def start(self, tag: str, values: dict[str, str | None]) -> None:
        hidden = self.frames[-1][1]
        if tag in _BOUNDARY and not hidden:
            self.parts.append(" ")
        if tag not in _VOID:
            self.frames.append((tag, hidden or tag in _NON_TEXT or is_hidden(tag, values)))

    def end(self, tag: str) -> bool:
        if tag in _BOUNDARY and not self.frames[-1][1]:
            self.parts.append(" ")
        for index in range(len(self.frames) - 1, -1, -1):
            if self.frames[index][0] == tag:
                del self.frames[index:]
                return True
        return False


class PageMarkerParser(HTMLParser):
    """Route explicit, visible print furniture separately from ordinary parser input."""

    def __init__(self, *, epub: bool = False) -> None:
        super().__init__(convert_charrefs=True)
        self._epub = epub
        self._marker: _PageMarker | None = None

    def handle_starttag(self, tag: str, attrs: Attributes) -> None:
        marker = self._marker
        if marker is not None:
            if len(marker.frames) < _MAX_MARKER_DEPTH:
                marker.start(tag, dict(attrs))
                return
            # Give implausibly nested markup back to the ordinary parser as body content.
            self._finish_marker(marker, closed=False)
        if tag not in _NON_TEXT and tag not in _VOID and self.can_mark_page_text():
            values = dict(attrs)
            roles = (values.get("role") or "").lower().split()
            kind = _ROLES.get(roles[0]) if roles else None
            if kind is None and self._epub and "pagebreak" in (values.get("epub:type") or "").split():
                kind = "page_number"
            if kind is not None:
                self._marker = _PageMarker(tag, kind, hidden=is_hidden(tag, values))
                return
        self.start_element(tag, attrs)

    def handle_endtag(self, tag: str) -> None:
        marker = self._marker
        if marker is not None:
            if tag in _VOID:
                return
            matched = marker.end(tag)
            if not marker.frames:
                self._finish_marker(marker, closed=True)
            if matched or tag not in _BOUNDARY:
                return
            self._finish_marker(marker, closed=False)
        self.end_element(tag)

    def handle_data(self, data: str) -> None:
        if self._marker is None:
            self.read_text(data)
        elif not self._marker.frames[-1][1]:
            self._marker.parts.append(data)

    def close(self) -> None:
        super().close()
        if self._marker is not None:
            self._finish_marker(self._marker, closed=False)

    def _finish_marker(self, marker: _PageMarker, *, closed: bool) -> None:
        self._marker = None
        raw = "".join(marker.parts)
        text = clean_inline(raw)
        if not text:
            return
        if closed and (marker.kind != "page_number" or _PAGE_LABEL.fullmatch(text)):
            self.read_page_text(marker.kind, text)
        else:
            self.read_text(raw)

    def can_mark_page_text(self) -> bool:
        raise NotImplementedError

    def start_element(self, tag: str, attrs: Attributes) -> None:
        raise NotImplementedError

    def end_element(self, tag: str) -> None:
        raise NotImplementedError

    def read_text(self, data: str) -> None:
        raise NotImplementedError

    def read_page_text(self, kind: Furniture, text: str) -> None:
        raise NotImplementedError
