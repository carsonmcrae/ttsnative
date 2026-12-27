# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Export a selected reading-text version with optional, explicitly requested Word comments.

Scope: Word, plain text, Markdown and printable HTML with escaped text, Unicode, paragraph and
verse structure, headings, and section breaks. Import source downloads use originals.py.
Does NOT belong: Audiobook encoding, network destinations or access to outside accounts.
"""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterator
from dataclasses import dataclass, field
from html import escape
from typing import Literal

from ltts.db import Database
from ltts.documents.edit_blocks import ParagraphText, heading_title, paragraphs
from ltts.documents.markdown_indents import INDENT_SPACE
from ltts.documents.revisions import version
from ltts.documents.structures import Indentation, ParagraphFormat
from ltts.documents.word_download import word_document
from ltts.documents.word_format import Run, runs_for
from ltts.errors import ConflictError, NotFoundError

Format = Literal["txt", "md", "docx", "html"]
TYPES = {
    "txt": "text/plain",
    "md": "text/markdown",
    "html": "text/html",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


@dataclass(frozen=True)
class Note:
    start: int
    stop: int
    body: str


@dataclass(frozen=True)
class ExportBlock:
    kind: str
    text: str
    fmt: ParagraphFormat | None = None
    notes: list[Note] = field(default_factory=list)
    heading_level: int = 1
    indentation: Indentation | None = None

    def runs(self) -> list[Run]:
        return runs_for(self.text, self.fmt) if self.fmt else [Run(self.text)]

    def cells(self) -> list[str]:
        if self.fmt is None or self.fmt.table is None:
            return []
        if self.text == self.fmt.text:
            return self.fmt.cells
        updated = self.text.split("; ")
        return updated if len(updated) == len(self.fmt.cells) else []


@dataclass(frozen=True)
class Chapter:
    title: str
    blocks: list[ExportBlock]
    notes: list[Note] = field(default_factory=list)

    def rendered(self) -> Iterator[ExportBlock]:
        if not self.blocks or (self.blocks[0].kind, heading_title(self.blocks[0].text)) != ("heading", self.title):
            yield ExportBlock("heading", self.title, notes=self.notes)
            yield from self.blocks
        else:
            head, *tail = self.blocks
            yield ExportBlock(head.kind, head.text, head.fmt, [*head.notes, *self.notes], head.heading_level)
            yield from tail


def _comments(conn: sqlite3.Connection, document: str, revision: int | None) -> list[sqlite3.Row]:
    if revision is not None and revision != version(conn, document):
        raise ConflictError("Comments can be included with the current Word document only.", code="comment_version")
    return conn.execute(
        "SELECT * FROM document_comments WHERE document_id=? ORDER BY created_at,id", (document,)
    ).fetchall()


def snapshot(
    db: Database, document: str, revision: int | None, *, include_comments: bool = False
) -> tuple[str, list[Chapter]]:
    with db.connect() as conn:
        conn.execute("BEGIN")
        doc = conn.execute("SELECT title,sections_json FROM documents WHERE id=?", (document,)).fetchone()
        if doc is None:
            raise NotFoundError("That document no longer exists.", code="document_not_found")
        if revision is not None and revision > version(conn, document):
            raise NotFoundError("That document version does not exist.", code="version_missing")
        source = conn.execute("SELECT formatting FROM document_sources WHERE document_id=?", (document,)).fetchone()
        formats = {int(k): ParagraphFormat(**v) for k, v in json.loads(source[0] if source else "{}").items()}
        notes = _comments(conn, document, revision) if include_comments else []
        blocks = paragraphs(conn, document)
        sections = json.loads(doc["sections_json"])
        for row in conn.execute(
            """SELECT * FROM paragraph_edits WHERE document_id=? AND version>?
                                   ORDER BY version DESC""",
            (document, revision),
        ):
            key = (row["section_idx"], row["paragraph_idx"])
            if row["before_indents"] is None:
                indents = blocks[key].indents if key in blocks else ()
            else:
                indents = tuple(json.loads(row["before_indents"]))
            blocks[key] = ParagraphText(row["kind"], row["before_text"], indents)
            section = sections[row["section_idx"]]
            if row["kind"] == "heading" and section["title"] == heading_title(row["after_text"]):
                section["title"] = heading_title(row["before_text"])
    return doc["title"], _chapters([section["title"] for section in sections], blocks, formats, notes)


def _chapters(
    titles: list[str],
    blocks: dict[tuple[int, int], ParagraphText],
    formats: dict[int, ParagraphFormat],
    notes: list[sqlite3.Row],
) -> list[Chapter]:
    chapters = [Chapter(title, []) for title in titles]
    locations: dict[tuple[int, int], list[ExportBlock]] = {}
    for (section_index, root), paragraph in sorted(blocks.items()):
        for index, para in enumerate(paragraph.text.split("\n\n")):
            if para:
                fmt = formats.get(root) if para == paragraph.text else None
                indentation = paragraph.indents[index] if index < len(paragraph.indents) else None
                block = ExportBlock(paragraph.kind, para, fmt, indentation=indentation)
                chapters[section_index].blocks.append(block)
                locations.setdefault((section_index, root), []).append(block)
    _place_notes(chapters, locations, notes)
    return chapters


def _blocks(chapters: list[Chapter]) -> Iterator[ExportBlock]:
    for chapter in chapters:
        yield from chapter.rendered()


def _place_paragraph_note(blocks: list[ExportBlock], note: sqlite3.Row) -> bool:
    start, length = note["quote_offset"], len(note["quote"])
    for block in blocks:
        if 0 <= start < len(block.text):
            stop = min(len(block.text), start + length) if length else len(block.text)
            block.notes.append(Note(start, stop, note["body"]))
            return True
        start -= len(block.text) + 2
    return False


def _place_notes(
    chapters: list[Chapter], locations: dict[tuple[int, int], list[ExportBlock]], notes: list[sqlite3.Row]
) -> None:
    detached = Chapter("Unattached comments", [])
    for note in notes:
        section, root, body = note["section_idx"], note["paragraph_idx"], note["body"]
        if not note["detached"] and root is None and 0 <= section < len(chapters):
            chapters[section].notes.append(Note(0, len(chapters[section].title), body))
            continue
        candidates = [] if note["detached"] else locations.get((section, root), [])
        if not _place_paragraph_note(candidates, note):
            # Older or damaged anchors can be unavailable without a stored detached flag.
            # Honor the explicit request to include those notes without attaching them elsewhere.
            quote = note["quote"] or "Deleted paragraph"
            detached.blocks.append(ExportBlock("paragraph", quote, notes=[Note(0, len(quote), body)]))
    if detached.blocks:
        chapters.append(detached)


def _html_run(run: Run) -> str:
    value = escape(run.text)
    if run.bold:
        value = "<strong>" + value + "</strong>"
    return "<em>" + value + "</em>" if run.italic else value


def _html_block(block: ExportBlock, cells: list[str]) -> str:
    if cells:
        return "<tr>" + "".join("<td>" + escape(cell) + "</td>" for cell in cells) + "</tr>"
    tag = "h2" if block.kind == "heading" else "p"
    indent = {"indent": ' style="text-indent:1.5em"', "no-indent": ' style="text-indent:0"'}.get(
        block.indentation or "", ""
    )
    return f"<{tag}{indent}>" + "".join(_html_run(run) for run in block.runs()) + f"</{tag}>"


def _html_section(chapter: Chapter) -> list[str]:
    parts = ["<section>"]
    table_id = None
    for block in chapter.rendered():
        cells = block.cells()
        current = block.fmt.table if cells and block.fmt else None
        if current != table_id:
            if table_id is not None:
                parts.append("</table>")
            if current is not None:
                parts.append("<table>")
            table_id = current
        parts.append(_html_block(block, cells))
    if table_id is not None:
        parts.append("</table>")
    parts.append("</section>")
    return parts


def _html(title: str, chapters: list[Chapter]) -> str:
    parts = [
        "<!doctype html><html><head><meta charset=utf-8><title>",
        escape(title),
        "</title><style>body{max-width:68ch;margin:2em auto;font:12pt/1.55 serif}"
        "p,h2{white-space:pre-wrap;overflow-wrap:anywhere}@media print{section+section{break-before:page}}"
        "</style></head><body>",
    ]
    for chapter in chapters:
        parts.extend(_html_section(chapter))
    return "".join([*parts, "</body></html>"])


def _markdown(text: str) -> str:
    # Treat imported content as literal text. A raw HTML tag, link, heading or list in a paragraph
    # should not become active markup when the downloaded Markdown is opened.
    return "".join("\\" + c if c in "\\`*_{}[]()<>#+-.!|~&=" else c for c in text).replace("\n", "  \n")


def _markdown_block(block: ExportBlock) -> str:
    text = _markdown(block.text)
    if block.kind != "heading":
        return ("&emsp;" if block.indentation == "indent" else "") + text
    # A Setext heading can carry a hard break without starting a new paragraph on import.
    return f"{text}\n===" if "\n" in text else f"# {text}"


def render(db: Database, document: str, fmt: Format, revision: int | None, *, include_comments: bool = False) -> bytes:
    if include_comments and fmt != "docx":
        raise ConflictError("Choose Word to include native comments.", code="comment_format")
    title, chapters = snapshot(db, document, revision, include_comments=include_comments)
    if fmt == "docx":
        return word_document(chapters)
    if fmt == "html":
        return _html(title, chapters).encode()
    blocks = _blocks(chapters)
    if fmt == "md":
        return ("\n\n".join(map(_markdown_block, blocks)) + "\n").encode()
    return (
        "\n\n".join((INDENT_SPACE if block.indentation == "indent" else "") + block.text for block in blocks) + "\n"
    ).encode()
