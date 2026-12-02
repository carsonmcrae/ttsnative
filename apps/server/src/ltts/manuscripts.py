# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Write and store an original manuscript directly in TTSNative.

Scope: Ordered chapters, optimistic editing, manuscript downloads, and explicit snapshots for reading.
Does NOT belong: Automatic replacement of published reading copies or their annotations.
"""

from __future__ import annotations

import codecs
import hashlib
import json
import re
from typing import Annotated, Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, Path, Request, Response
from markdown_it import MarkdownIt
from markdown_it.token import Token
from pydantic import AfterValidator, ConfigDict, Field

from ltts.common import ApiModel, ensure_free_space, new_id, utc_now
from ltts.container import ServicesDep
from ltts.documents.document_export import TYPES, Chapter, ExportBlock
from ltts.documents.schemas import DocumentDetail
from ltts.documents.structures import ParagraphFormat
from ltts.documents.word_download import word_document
from ltts.errors import AppError, ConflictError, ForbiddenError, NotFoundError
from ltts.storage_router import local_peer

_TITLE_LIMIT = 180
_CHAPTER_LIMIT = 200_000
_TABLE_LIMIT = 100
_ID_FORMAT = r"^[0-9a-f]{32}$"
_MARKDOWN = MarkdownIt("commonmark", {"html": False})
_XML_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")


def _title(value: str) -> str:
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValueError("Enter a title.")
    return cleaned


Title = Annotated[str, Field(min_length=1, max_length=_TITLE_LIMIT), AfterValidator(_title)]
ChapterId = Annotated[str, Field(pattern=_ID_FORMAT)]
ManuscriptId = Annotated[str, Path(pattern=_ID_FORMAT)]


class ManuscriptChapter(ApiModel):
    model_config = ConfigDict(extra="forbid")

    id: ChapterId
    title: Title
    text: str = Field(max_length=_CHAPTER_LIMIT)


class ManuscriptStart(ApiModel):
    model_config = ConfigDict(extra="forbid")

    title: Title


class ManuscriptWrite(ManuscriptStart):
    author: str = Field(max_length=_TITLE_LIMIT)
    revision: int = Field(ge=1)
    chapters: list[ManuscriptChapter] = Field(min_length=1, max_length=120)


class Manuscript(ManuscriptWrite):
    id: str
    updated_at: str


class ManuscriptSummary(ApiModel):
    id: str
    title: str
    author: str
    updated_at: str
    chapter_count: int


def _host(request: Request, services: ServicesDep) -> None:
    if not local_peer(request, services) or services.lan.serving(request.scope):
        raise ForbiddenError("Write manuscripts on the computer running TTSNative.", code="not_allowed_remotely")


router = APIRouter(prefix="/api/manuscripts", tags=["manuscripts"], dependencies=[Depends(_host)])


@router.get("")
def list_manuscripts(services: ServicesDep) -> list[ManuscriptSummary]:
    with services.db.connect() as conn:
        rows = conn.execute(
            "SELECT id,title,author,updated_at,json_array_length(chapters) AS chapter_count "
            "FROM manuscripts ORDER BY updated_at DESC,title,id"
        ).fetchall()
    return [ManuscriptSummary.model_validate(dict(row)) for row in rows]


@router.post("", status_code=201)
def start_manuscript(body: ManuscriptStart, services: ServicesDep) -> Manuscript:
    item = Manuscript(
        id=new_id(),
        title=body.title,
        author="",
        revision=1,
        updated_at=utc_now(),
        chapters=[ManuscriptChapter(id=new_id(), title="Chapter 1", text="")],
    )
    with services.db.connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if conn.execute("SELECT COUNT(*) FROM manuscripts").fetchone()[0] >= _TABLE_LIMIT:
            raise ConflictError("Your writing desk already has 100 manuscripts.", code="manuscript_limit")
        conn.execute(
            "INSERT INTO manuscripts (id,title,author,revision,updated_at,chapters) VALUES (?,?,?,?,?,?)",
            (item.id, item.title, item.author, item.revision, item.updated_at, _chapter_data(item.chapters)),
        )
    return item


@router.get("/{manuscript_id}")
def get_manuscript(manuscript_id: ManuscriptId, services: ServicesDep) -> Manuscript:
    with services.db.connect() as conn:
        row = conn.execute("SELECT * FROM manuscripts WHERE id=?", (manuscript_id,)).fetchone()
    if row is None:
        raise NotFoundError("That manuscript no longer exists.", code="manuscript_missing")
    return Manuscript.model_validate({**dict(row), "chapters": json.loads(row["chapters"])})


def _chapter_data(chapters: list[ManuscriptChapter]) -> str:
    return json.dumps([chapter.model_dump() for chapter in chapters], ensure_ascii=False)


@router.put("/{manuscript_id}")
def save_manuscript(manuscript_id: ManuscriptId, body: ManuscriptWrite, services: ServicesDep) -> Manuscript:
    if len({chapter.id for chapter in body.chapters}) != len(body.chapters):
        raise AppError("Each chapter needs its own identifier.", code="duplicate_chapter")
    if sum(len(chapter.text) for chapter in body.chapters) > services.settings.max_text_chars:
        raise AppError("The manuscript exceeds this library’s text limit.", code="manuscript_text_limit")
    item = Manuscript.model_validate(
        {
            **body.model_dump(by_alias=False),
            "id": manuscript_id,
            "updated_at": utc_now(),
            "revision": body.revision + 1,
            "author": " ".join(body.author.split()),
        }
    )
    with services.db.connect() as conn:
        updated = conn.execute(
            "UPDATE manuscripts SET title=?,author=?,chapters=?,updated_at=?,revision=? WHERE id=? AND revision=?",
            (
                item.title,
                item.author,
                _chapter_data(item.chapters),
                item.updated_at,
                item.revision,
                manuscript_id,
                body.revision,
            ),
        )
        if not updated.rowcount:
            raise ConflictError("This draft changed elsewhere. Reopen it before saving.", code="manuscript_changed")
    return item


def _escape(value: str) -> str:
    return re.sub(r"([\\\x60*_{}\[\]()#+.!|<>~])", r"\\\1", value)


def _markdown(item: Manuscript, *, cover: bool) -> str:
    chunks = [f"# {_escape(item.title)}", *([_escape(item.author)] if item.author else [])] if cover else []
    level = "##" if cover else "#"
    for chapter in item.chapters:
        chunks.extend((f"{level} {_escape(chapter.title)}", chapter.text.strip("\r\n")))
    return "\n\n".join(chunk for chunk in chunks if chunk) + "\n"


def _formatted(token: Token, listing: str, kind: Literal["heading", "paragraph"]) -> ExportBlock:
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
    return ExportBlock(kind, full, ParagraphFormat(full, spans=spans, listing=listing))


def _word_chapter(chapter: ManuscriptChapter) -> Chapter:
    blocks: list[ExportBlock] = []
    lists: list[str] = []
    kind: Literal["heading", "paragraph"] = "paragraph"
    for token in _MARKDOWN.parse(_XML_CONTROL.sub("", chapter.text)):
        match token.type:
            case "bullet_list_open" | "ordered_list_open":
                lists.append("bullet" if token.type == "bullet_list_open" else "number")
            case "bullet_list_close" | "ordered_list_close":
                lists.pop()
            case "heading_open" | "paragraph_open":
                kind = "heading" if token.type == "heading_open" else "paragraph"
            case "inline":
                blocks.append(_formatted(token, lists[-1] if lists else "", kind))
            case "fence" | "code_block":
                blocks.append(ExportBlock("paragraph", token.content.rstrip("\n")))
    return Chapter(_XML_CONTROL.sub("", chapter.title), blocks)


@router.get("/{manuscript_id}/export", response_class=Response)
def export_manuscript(
    manuscript_id: ManuscriptId, services: ServicesDep, format: Literal["md", "docx"] = "docx"
) -> Response:
    item = get_manuscript(manuscript_id, services)
    if format == "md":
        data = _markdown(item, cover=True).encode()
    else:
        cover = Chapter(
            _XML_CONTROL.sub("", item.title),
            [ExportBlock("paragraph", _XML_CONTROL.sub("", item.author))] if item.author else [],
        )
        data = word_document([cover, *(_word_chapter(chapter) for chapter in item.chapters)])
    name = quote(item.title, safe="")
    return Response(
        data,
        media_type=TYPES[format],
        headers={"Content-Disposition": f"attachment; filename=manuscript.{format}; filename*=UTF-8''{name}.{format}"},
    )


@router.post("/{manuscript_id}/read", status_code=201)
def read_manuscript(manuscript_id: ManuscriptId, services: ServicesDep) -> DocumentDetail:
    item = get_manuscript(manuscript_id, services)
    if not any(chapter.text.strip() for chapter in item.chapters):
        raise AppError("Write some text before opening a reading copy.", code="empty_manuscript")
    source = codecs.BOM_UTF8 + _markdown(item, cover=False).encode()
    folder = services.settings.path("tmp")
    ensure_free_space(folder, len(source), services.settings.min_free_disk_mb)
    path = folder / f"{new_id()}.md"
    try:
        path.write_bytes(source)
        return services.document_service.ingest_file(
            path,
            item.title.replace("/", "–").replace("\\", "–") + ".md",
            len(source),
            hashlib.sha256(source).hexdigest(),
            title=item.title,
            author=item.author,
        )
    finally:
        path.unlink(missing_ok=True)
