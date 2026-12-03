# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Render saved Writing Desk manuscripts for download and for a reading copy.

Scope: Markdown source, plain text, formatted Word, offline HTML, and text-only EPUB.
Does NOT belong: Editing a manuscript, fetching external images or producing audiobook media.
"""

from __future__ import annotations

import re
from collections.abc import Iterator, Sequence
from html import escape
from itertools import takewhile
from typing import Literal

from markdown_it import MarkdownIt
from markdown_it.renderer import RendererHTML
from markdown_it.token import Token
from markdown_it.utils import EnvType, OptionsDict
from pydantic import BaseModel, ConfigDict

from ltts.documents.document_export import TYPES, Chapter, ExportBlock
from ltts.documents.markdown_indents import preserve_indents
from ltts.documents.structures import ParagraphFormat
from ltts.documents.word_download import word_document
from ltts.manuscript_epub import text_epub
from ltts.manuscript_models import Manuscript, ManuscriptChapter

ManuscriptFormat = Literal["docx", "md", "html", "txt", "epub"]
DOWNLOAD_TYPES = {**TYPES, "epub": "application/epub+zip"}
_XML_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]")


class ManuscriptDownload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    format: ManuscriptFormat = "docx"
    title_page: bool = True
    include_author: bool = True
    contents: bool = False
    chapter_breaks: bool = True


class _OfflineMarkup(RendererHTML):
    def image(self, tokens: Sequence[Token], idx: int, options: OptionsDict, env: EnvType) -> str:
        return escape(self.renderInlineAsText(tokens[idx].children or [], options, env))


_MARKDOWN = preserve_indents(
    MarkdownIt("commonmark", {"html": False, "breaks": True, "xhtmlOut": True}, renderer_cls=_OfflineMarkup).enable(
        "table"
    )
)


def _escape(value: str) -> str:
    return re.sub(r"([\\\x60*_{}\[\]()#+.!|<>~])", r"\\\1", value)


def markdown_manuscript(item: Manuscript, *, cover: bool, author: str = "", contents: bool = False) -> str:
    chunks = [f"# {_escape(item.title)}"] if cover else []
    if author:
        chunks.append(_escape(author))
    if contents:
        chunks.append("## Contents\n\n" + "\n".join(f"- {_escape(chapter.title)}" for chapter in item.chapters))
    level = "##" if cover else "#"
    for chapter in item.chapters:
        chunks.extend((f"{level} {_escape(chapter.title)}", chapter.text.strip("\r\n")))
    return "\n\n".join(chunk for chunk in chunks if chunk) + "\n"


def _formatted(token: Token, listing: str, level: int) -> ExportBlock:
    parts: list[str] = []
    spans: list[tuple[int, int, bool, bool]] = []
    bold = italic = False
    index = 0
    for child in token.children or []:
        match child.type:
            case "strong_open" | "strong_close":
                bold = child.type == "strong_open"
                continue
            case "em_open" | "em_close":
                italic = child.type == "em_open"
                continue
            case "softbreak" | "hardbreak":
                text = "\n"
            case "text" | "code_inline" | "image":
                text = child.content
            case _:
                continue
        parts.append(text)
        if text and (bold or italic):
            spans.append((index, index + len(text), bold, italic))
        index += len(text)
    full = "".join(parts)
    kind = "heading" if level else "paragraph"
    return ExportBlock(kind, full, ParagraphFormat(full, spans=spans, listing=listing), heading_level=level or 1)


def _table(tokens: Iterator[Token], table_id: int) -> Iterator[ExportBlock]:
    cells: list[str] = []
    for token in takewhile(lambda part: part.type != "table_close", tokens):
        if token.type == "tr_open":
            cells = []
        elif token.type == "inline":
            cells.append(_formatted(token, "", 0).text)
        elif token.type == "tr_close":
            text = "; ".join(cells)
            yield ExportBlock("paragraph", text, ParagraphFormat(text, table=table_id, cells=cells))


def _listing(value: list[str]) -> str:
    if len(value) < 2:
        return value[-1] if value else ""
    return f"{value[-1]}-{min(len(value), 3)}"


def _word_chapter(chapter: ManuscriptChapter) -> Chapter:
    blocks: list[ExportBlock] = []
    lists: list[str] = []
    level = 0
    tokens = iter(_MARKDOWN.parse(_XML_CONTROL.sub("", chapter.text)))
    for token in tokens:
        match token.type:
            case "bullet_list_open" | "ordered_list_open":
                lists.append("bullet" if token.type == "bullet_list_open" else "number")
            case "bullet_list_close" | "ordered_list_close":
                lists.pop()
            case "heading_open":
                level = max(2, int(token.tag[1:]))
            case "paragraph_open":
                level = 0
            case "inline":
                blocks.append(_formatted(token, _listing(lists), level))
            case "fence" | "code_block":
                blocks.append(ExportBlock("paragraph", token.content.rstrip("\n")))
            case "table_open":
                blocks.extend(_table(tokens, len(blocks)))
    return Chapter(_XML_CONTROL.sub("", chapter.title), blocks)


def _leading(item: Manuscript, options: ManuscriptDownload, author: str) -> list[Chapter]:
    pages: list[Chapter] = []
    if options.title_page:
        pages.append(Chapter(_XML_CONTROL.sub("", item.title), [ExportBlock("paragraph", author)] if author else []))
    if options.contents:
        pages.append(
            Chapter(
                "Contents",
                [
                    ExportBlock("paragraph", title, ParagraphFormat(title, listing="bullet"))
                    for chapter in item.chapters
                    if (title := _XML_CONTROL.sub("", chapter.title))
                ],
            )
        )
    return pages


def _plain_block(block: ExportBlock) -> str:
    if block.fmt and block.fmt.listing:
        style, _, indent = block.fmt.listing.partition("-")
        return "  " * (int(indent or "1") - 1) + ("1. " if style == "number" else "- ") + block.text
    return block.text


def _rendered_chapters(item: Manuscript) -> list[tuple[str, str]]:
    return [
        (_XML_CONTROL.sub("", chapter.title), _MARKDOWN.render(_XML_CONTROL.sub("", chapter.text)))
        for chapter in item.chapters
    ]


def _html_manuscript(item: Manuscript, options: ManuscriptDownload, author: str) -> bytes:
    title = escape(_XML_CONTROL.sub("", item.title))
    chapters = [(escape(name), body) for name, body in _rendered_chapters(item)]
    writer = escape(author)
    cover = f'<header class="cover"><h1>{title}</h1><p>{writer}</p></header>' if options.title_page else ""
    author_meta = f'<meta name="author" content="{writer}">' if author else ""
    links = "".join(f'<li><a href="#chapter-{index}">{name}</a></li>' for index, (name, _) in enumerate(chapters, 1))
    contents = f'<nav aria-label="Contents"><h2>Contents</h2><ol>{links}</ol></nav>' if options.contents else ""
    sections = "".join(
        f'<section class="chapter" id="chapter-{index}"><h2>{name}</h2>{body}</section>'
        for index, (name, body) in enumerate(chapters, 1)
    )
    breaks = ".chapter+.chapter{break-before:page}" if options.chapter_breaks else ""
    return (
        '<!doctype html><html lang="und"><head><meta charset="utf-8">'
        "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'\">"
        f"{author_meta}<title>{title}</title>"
        "<style>body{max-width:68ch;margin:2em auto;padding:0 1em;font:12pt/1.55 serif}"
        "pre{white-space:pre-wrap}table{border-collapse:collapse}th,td{border:1px solid;padding:.25em}"
        f"@media print{{.cover{{break-after:page}}{breaks}}}</style></head>"
        f"<body>{cover}{contents}{sections}</body></html>"
    ).encode()


def render_manuscript(item: Manuscript, options: ManuscriptDownload) -> bytes:
    author = _XML_CONTROL.sub("", item.author) if options.include_author else ""
    match options.format:
        case "md":
            return markdown_manuscript(
                item, cover=options.title_page, author=author, contents=options.contents
            ).encode()
        case "html":
            return _html_manuscript(item, options, author)
        case "epub":
            return text_epub(
                _XML_CONTROL.sub("", item.title),
                author,
                _rendered_chapters(item),
                title_page=options.title_page,
                contents=options.contents,
            )
    chapters = [*_leading(item, options, author), *(_word_chapter(chapter) for chapter in item.chapters)]
    if options.format == "docx":
        return word_document(
            chapters,
            title=_XML_CONTROL.sub("", item.title),
            author=author,
            chapter_breaks=options.chapter_breaks,
            cover_page=options.title_page,
        )
    sections = [author] if author and not options.title_page else []
    sections.extend("\n\n".join(_plain_block(block) for block in chapter.rendered()) for chapter in chapters)
    return ("\n\n".join(sections) + "\n").encode()
