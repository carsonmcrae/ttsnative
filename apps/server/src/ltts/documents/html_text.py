# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Turn (X)HTML chapter files into heading and paragraph blocks.

Scope: ``BlockBuilder``, which gathers text into blocks as block-level tags open and close (h1–h6
become headings, image alt text is kept, a ``<br>`` inside a paragraph ends a block that the next
one continues, so verse keeps its lines), and a tolerant ``html.parser``-based walker for EPUB
chapters that drops script/style/head/nav content. ``html.parser`` never fetches external
resources or expands DTD entities, which makes it safe for untrusted content.
Does NOT belong: EPUB packaging (``extract_epub.py``) or whole web pages (``extract_html.py``).
"""

from __future__ import annotations

from collections import Counter

from ltts.documents.emphasis import InlineText
from ltts.documents.html_page_markers import PageMarkerParser
from ltts.documents.structures import Block, Furniture, Indentation

_SKIP = {"script", "style", "head", "title", "nav", "svg", "math", "template", "noscript", "rt", "rp"}
BLOCKS = {
    "p", "div", "section", "article", "li", "blockquote", "pre", "tr", "td", "th", "dd", "dt",
    "figcaption", "aside", "header", "footer", "body", "br", "hr", "ul", "ol", "table", "mbp:pagebreak",
}  # fmt: skip
HEADINGS = {"h1", "h2", "h3", "h4", "h5", "h6"}
EMPHASIS_TAGS = {"b", "strong", "i", "em"}
_INDENT_STYLES: dict[str, Indentation] = {"text-indent:1.5em": "indent", "text-indent:0": "no-indent"}


def active_emphasis(tags: Counter[str]) -> tuple[bool, bool]:
    return bool(tags["b"] or tags["strong"]), bool(tags["i"] or tags["em"])


class BlockBuilder:
    """Collects text into heading and paragraph blocks; ``levels`` holds each block's heading level (0 = text)."""

    def __init__(self) -> None:
        self.blocks: list[Block] = []
        self.levels: list[int] = []
        self.chars = 0
        self._buffer = InlineText()
        self._level = 0
        self._indentation: Indentation | None = None

    def flush(self, *, line_break: bool = False) -> bool:
        """Close the text gathered so far as a block; ``line_break`` marks a ``<br>`` inside a paragraph."""
        indentation = self._indentation or ("indent" if self._buffer.has_indent() else None)
        text, spans = self._buffer.finish()
        self._buffer = InlineText()
        self._indentation = None
        if not text:
            return False
        self.blocks.append(
            Block(
                "heading" if self._level else "paragraph",
                text,
                line_break=line_break,
                emphasis=spans,
                indentation=None if self._level else indentation,
            )
        )
        self.levels.append(self._level)
        self.chars += len(text)
        return True

    def _end_paragraph(self) -> None:
        """A block-level boundary: a line break just before it broke no line, so the block ends its paragraph."""
        if not self.flush() and self.blocks and self.blocks[-1].line_break:
            self.blocks[-1].line_break = False

    def start(
        self, tag: str, attrs: list[tuple[str, str | None]], emphasis: tuple[bool, bool] = (False, False)
    ) -> None:
        if tag in HEADINGS:
            self._end_paragraph()
            self._level = int(tag[1])
        elif tag == "br":
            self.flush(line_break=True)
        elif tag in BLOCKS:
            self._end_paragraph()
            if tag == "p":
                style = (dict(attrs).get("style") or "").replace(" ", "").rstrip(";")
                self._indentation = _INDENT_STYLES.get(style)
        elif tag == "img":
            alt = dict(attrs).get("alt")
            if alt and len(alt) > 3:
                self.text(f" {alt} ", emphasis)

    def end(self, tag: str) -> None:
        if tag in HEADINGS:
            self._end_paragraph()
            self._level = 0
        elif tag == "br":  # <br/> arrives as a start and an end; a stray </br> breaks a line like <br>
            self.flush(line_break=True)
        elif tag in BLOCKS:
            self._end_paragraph()

    def text(self, data: str, emphasis: tuple[bool, bool]) -> None:
        self._buffer.add(data, emphasis)

    def page_text(self, kind: Furniture, text: str) -> None:
        if kind != "page_number":
            self._end_paragraph()
        # A print-page marker can sit inside a sentence. Keep the surrounding prose together.
        self.blocks.append(Block("paragraph", text, furniture=kind))
        self.levels.append(0)
        self.chars += len(text)


class _BlockCollector(PageMarkerParser):
    def __init__(self) -> None:
        super().__init__(epub=True)
        self.builder = BlockBuilder()
        self._skip_depth = 0
        self._emphasis: Counter[str] = Counter()

    def can_mark_page_text(self) -> bool:
        return not self._skip_depth

    def start_element(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _SKIP:
            self._skip_depth += 1
        elif tag in EMPHASIS_TAGS:
            if not self._skip_depth:
                self._emphasis[tag] += 1
        elif tag != "img" or not self._skip_depth:
            self.builder.start(tag, attrs, active_emphasis(self._emphasis))

    def end_element(self, tag: str) -> None:
        if tag in _SKIP:
            self._skip_depth = max(0, self._skip_depth - 1)
        elif tag in EMPHASIS_TAGS:
            if not self._skip_depth and self._emphasis[tag]:
                self._emphasis[tag] -= 1
        else:
            self.builder.end(tag)

    def read_text(self, data: str) -> None:
        if not self._skip_depth:
            self.builder.text(data, active_emphasis(self._emphasis))

    def read_page_text(self, kind: Furniture, text: str) -> None:
        self.builder.page_text(kind, text)

    def close(self) -> None:
        super().close()
        self.builder.flush()


def html_to_blocks(markup: str) -> list[Block]:
    collector = _BlockCollector()
    collector.feed(markup)
    collector.close()
    return collector.builder.blocks
