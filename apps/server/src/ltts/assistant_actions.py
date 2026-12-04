# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Typed tools the local assistant can request through TTSNative's existing services.

Scope: Bounded library metadata, validated navigation, and previews for specific local changes.
Does NOT belong: Provider requests, browser authorization, or generic command execution.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Annotated, Any, Literal
from urllib.parse import urlencode

from pydantic import Field, StringConstraints

from ltts.agent.router import navigation
from ltts.agent.schemas import Identifier, NavigationRequest
from ltts.assistant_action_types import ActionContext, ActionPlan, AssistantBrowserAction, ToolInput, ToolOutput, tool
from ltts.assistant_cast_tool import CORRECT_SPEAKER
from ltts.assistant_chapter_tools import CHAPTER_TOOLS, available_app_voice
from ltts.assistant_title_matching import BOOK_RESULT_TITLE_LIMIT, title_candidates, title_key
from ltts.discovery.ranking import MAX_QUERY_LENGTH, MAX_WORDS, rank, words
from ltts.documents.bookmarks import BookmarkIn
from ltts.documents.casting import CharacterAssignment
from ltts.documents.schemas import MAX_TITLE_CHARS
from ltts.documents.styling_router import assign_character
from ltts.engines.router import list_voices
from ltts.errors import AppError, ConflictError, NotFoundError
from ltts.manuscript_models import ManuscriptStart, ManuscriptWrite
from ltts.manuscripts import get_manuscript, list_manuscripts, save_manuscript, start_manuscript
from ltts.preferences import Preferences

_RESULT_LIMIT = 8
_LABEL_LIMIT = 180
Query = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_QUERY_LENGTH)]
VoiceId = Annotated[str, StringConstraints(min_length=1, max_length=120)]


class Find(ToolInput):
    query: Query


class FindBooks(ToolInput):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_TITLE_CHARS)]
    exact: bool = False
    resolve: bool = False


class BookTarget(ToolInput):
    document_id: Identifier


class OpenIncluded(ToolInput):
    work_id: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{1,79}$")


class Navigate(ToolInput):
    section: Annotated[str, Field(min_length=1, max_length=40)]
    language: Query | None = None


class ManuscriptTarget(ToolInput):
    manuscript_id: Identifier


class ManuscriptOutline(ManuscriptTarget):
    chapter_number: int | None = Field(default=None, ge=1, le=120)


class NewManuscript(ToolInput):
    title: str = Field(min_length=1, max_length=180)


class ChapterEdit(ToolInput):
    manuscript_id: Identifier
    chapter_id: Identifier
    position: Literal["beginning", "end", "replace_selection"]
    text: str = Field(min_length=1, max_length=4_000)


class CharacterVoice(BookTarget):
    character: str = Field(min_length=1, max_length=80)
    voice_id: VoiceId


class Passage(BookTarget):
    segment_index: int = Field(ge=0, le=2_000_000)


class Bookmark(Passage):
    note: str | None = Field(default=None, max_length=500)


class Setting(ToolInput):
    name: Literal["defaultVoiceId", "playbackRate", "pace", "autoScroll", "skipSeconds"]
    value: str | int | float | bool = Field(union_mode="left_to_right")


def _matches(query: str, entries: Iterable[tuple[str, dict[str, Any]]]) -> list[dict[str, Any]]:
    tokens = words(query)[:MAX_WORDS]
    if not tokens:
        return []
    ranked = [(score, label, value) for label, value in entries if (score := rank(tokens, label)) >= 0]
    ranked.sort(key=lambda entry: (entry[0], entry[1].casefold()))
    return [value for _, _, value in ranked[:_RESULT_LIMIT]]


def _read(title: str, key: str, values: list[dict[str, Any]]) -> ActionPlan:
    return ActionPlan(title, "", lambda: ToolOutput(title, {key: values}))


def _route(path: str, summary: str) -> ToolOutput:
    return ToolOutput(summary, action=AssistantBrowserAction(kind="navigate", path=path))


def _capabilities(_: ActionContext, __: ToolInput) -> ActionPlan:
    return _read(
        "Verified the local TTSNative application tool registry.",
        "tools",
        [{"name": item.name, "access": item.access} for item in TOOLS],
    )


def _books(ctx: ActionContext, query: FindBooks) -> ActionPlan:
    documents = ctx.services.document_repo.list_all()
    included = ctx.services.catalog.list_all()
    entries: list[tuple[str, dict[str, Any]]] = [
        *((doc.title, {"title": doc.title[:BOOK_RESULT_TITLE_LIMIT], "documentId": doc.id}) for doc in documents),
        *(
            (
                work.title,
                {
                    "title": work.title[:BOOK_RESULT_TITLE_LIMIT],
                    "workId": work.work_id,
                    "downloadRequired": work.download_required,
                },
            )
            for work in included
            if not work.hidden and not work.document_id
        ),
    ]
    if query.exact:
        key = title_key(query.query)
        return _read(
            "Searched for this exact title.",
            "books",
            [value for title, value in entries if title_key(title) == key][:_RESULT_LIMIT],
        )
    matches = title_candidates(query.query, entries) if query.resolve else _matches(query.query, entries)
    return _read(
        "Searched books by title.",
        "books",
        matches[:_RESULT_LIMIT],
    )


def _book(ctx: ActionContext, args: BookTarget) -> ActionPlan:
    document_id = args.document_id
    title = ctx.services.document_repo.summary(document_id).title
    return ActionPlan(
        f"Open {title}",
        "Open this book in the reader.",
        lambda: _route(f"/read/{document_id}", f"Open {title} in the reader."),
    )


def _included(ctx: ActionContext, args: OpenIncluded) -> ActionPlan:
    work = next((entry for entry in ctx.services.catalog.list_all() if entry.work_id == args.work_id), None)
    if work is None or work.hidden:
        raise NotFoundError("That book is unavailable in Explore.")
    if work.download_required:
        raise AppError("Open this book in Explore to review and approve its download.")

    def apply() -> ToolOutput:
        current = next((entry for entry in ctx.services.catalog.list_all() if entry.work_id == args.work_id), None)
        if current is None or current.hidden or current.download_required:
            raise ConflictError("That book’s availability changed. Review it in Explore.")
        try:
            document = ctx.services.catalog.open(args.work_id, allow_download=False)
        finally:
            ctx.services.storage.invalidate()
        return _route(f"/read/{document.id}", f"Opened {document.title} in the library.")

    return ActionPlan(f"Open {work.title}", "Add the locally available book to your Library and open it.", apply)


def _resume(ctx: ActionContext, args: BookTarget) -> ActionPlan:
    doc = ctx.services.document_repo.summary(args.document_id)

    def apply() -> ToolOutput:
        current = ctx.services.document_repo.summary(doc.id)
        voice = current.progress.voice_id if current.progress else None
        if voice and not any(entry.id == voice and entry.available for entry in list_voices(ctx.services)):
            voice = None
        return ToolOutput(
            f"Opened {doc.title} and requested playback.",
            action=AssistantBrowserAction(
                kind="resume",
                path=f"/read/{doc.id}",
                document_id=doc.id,
                voice_id=voice,
                segment_index=current.progress.segment_index if current.progress else 0,
            ),
        )

    place = "the saved place" if doc.progress else "the beginning"
    return ActionPlan(f"Resume {doc.title}", f"Open the reader and start playback at {place}.", apply)


_NAVIGATION_NAMES = {
    "write": "Writing Desk",
    "simple-tts": "Simple TTS",
    "studio": "Voice Studio",
    "help": "Help & Tutorials",
    "settings-lan": "Phones & tablets settings",
    "settings-speech-api": "Speech API settings",
    "settings-music-effects": "Music & sound effects settings",
    "settings-backup-recovery": "Backup & recovery settings",
}


def _navigate(ctx: ActionContext, args: Navigate) -> ActionPlan:
    path = navigation(NavigationRequest.model_validate({"section": args.section})).path
    if args.language:
        if path != "/voices" or not any(voice.language == args.language for voice in list_voices(ctx.services)):
            raise AppError("Choose a supported language from the voice catalogue.")
        path += "?" + urlencode({"language": args.language})
    noun = args.section.removeprefix("settings-").replace("-", " ").capitalize()
    fallback = f"{noun} settings" if args.section.startswith("settings-") else noun
    name = _NAVIGATION_NAMES.get(args.section, fallback)
    return ActionPlan(f"Open {name}", f"Navigate to {name} in this window.", lambda: _route(path, f"Open {name}."))


def _voices(ctx: ActionContext, query: Find) -> ActionPlan:
    return _read(
        "Searched the voice catalogue.",
        "voices",
        _matches(
            query.query,
            (
                (
                    f"{voice.name} {voice.language} {voice.engine_id}",
                    {
                        "name": voice.name[:_LABEL_LIMIT],
                        "voiceId": voice.id,
                        "language": voice.language,
                        "available": voice.available,
                    },
                )
                for voice in list_voices(ctx.services)
            ),
        ),
    )


def _manuscripts(ctx: ActionContext, query: Find) -> ActionPlan:
    return _read(
        "Searched the Writing Desk.",
        "manuscripts",
        _matches(
            query.query,
            (
                (row.title, {"manuscriptId": row.id, "title": row.title, "chapters": row.chapter_count})
                for row in list_manuscripts(ctx.services)
            ),
        ),
    )


def _outline(ctx: ActionContext, args: ManuscriptOutline) -> ActionPlan:
    draft = get_manuscript(args.manuscript_id, ctx.services)
    numbered = list(enumerate(draft.chapters, start=1))
    chapters = (
        numbered[:16]
        if args.chapter_number is None
        else [(index, chapter) for index, chapter in numbered if index == args.chapter_number]
    )
    return _read(
        f"Read the chapter titles in {draft.title}.",
        "chapters",
        [{"chapterId": chapter.id, "title": chapter.title, "number": index} for index, chapter in chapters],
    )


def _open_manuscript(ctx: ActionContext, args: ManuscriptTarget) -> ActionPlan:
    draft = get_manuscript(args.manuscript_id, ctx.services)
    return ActionPlan(
        f"Open {draft.title}",
        "Open the manuscript in Writing Desk.",
        lambda: _route(f"/write/{draft.id}", f"Open {draft.title}."),
    )


def _new_manuscript(ctx: ActionContext, args: NewManuscript) -> ActionPlan:
    body = ManuscriptStart(title=args.title)

    def apply() -> ToolOutput:
        manuscript = start_manuscript(body, ctx.services)
        return _route(f"/write/{manuscript.id}", f"Created {manuscript.title}.")

    return ActionPlan(f"Create {body.title}", "Create a manuscript with one empty chapter and open it.", apply)


def _edit(ctx: ActionContext, args: ChapterEdit) -> ActionPlan:
    draft = get_manuscript(args.manuscript_id, ctx.services)
    chapter = next((item for item in draft.chapters if item.id == args.chapter_id), None)
    if chapter is None:
        raise NotFoundError("That chapter no longer exists.")
    if args.position == "replace_selection":
        if not ctx.selection or len(ctx.selection) > 1_500 or chapter.text.count(ctx.selection) != 1:
            raise AppError("Choose an excerpt that occurs once in the saved chapter before replacing it.")
        text = chapter.text.replace(ctx.selection, args.text, 1)
        preview = f"Replace:\n{ctx.selection}\n\nWith:\n{args.text}"
    else:
        ordered = (args.text, chapter.text) if args.position == "beginning" else (chapter.text, args.text)
        text = "\n\n".join(part for part in ordered if part)
        preview = f"Insert at the {args.position} of the saved chapter:\n\n{args.text}"
    chapters = [
        item.model_dump() if item.id != chapter.id else {**item.model_dump(), "text": text} for item in draft.chapters
    ]
    edit = ManuscriptWrite.model_validate(
        {"title": draft.title, "author": draft.author, "revision": draft.revision, "chapters": chapters}
    )

    def apply() -> ToolOutput:
        save_manuscript(draft.id, edit, ctx.services)
        return ToolOutput(f"Saved the approved edit in {draft.title} · {chapter.title}.")

    return ActionPlan(f"Edit {draft.title} · {chapter.title}", preview, apply)


def _characters(ctx: ActionContext, args: BookTarget) -> ActionPlan:
    entries = ctx.services.casting.list_for(args.document_id)[:20]
    return _read(
        "Read the cast list.",
        "characters",
        [{"name": item.name, "voiceId": item.voice_id, "lines": item.lines} for item in entries],
    )


def _character_voice(ctx: ActionContext, args: CharacterVoice) -> ActionPlan:
    doc = ctx.services.document_repo.summary(args.document_id)
    spec = available_app_voice(ctx, args.voice_id)
    assignment = CharacterAssignment(name=args.character, voice_id=spec.id)

    def apply() -> ToolOutput:
        assign_character(doc.id, assignment, ctx.services)
        return ToolOutput(f"Assigned {spec.name} to {assignment.name} in {doc.title}.")

    return ActionPlan(f"Assign {spec.name} to {assignment.name}", f"Set this character’s voice in {doc.title}.", apply)


def _bookmark(ctx: ActionContext, args: Bookmark) -> ActionPlan:
    doc = ctx.services.document_repo.summary(args.document_id)
    store = ctx.services.bookmarks
    current = store.snapshot(doc.id, args.segment_index)
    keep_note = args.note is None
    supplied = (args.note or "").strip()
    body = BookmarkIn(segment_index=args.segment_index, note=supplied)
    before = (current.note or "No note") if current.bookmark_id is not None else "No bookmark"
    after = (current.note if keep_note else supplied) or "No note"

    def apply() -> ToolOutput:
        store.add(doc.id, body, expected=current, keep_existing_note=keep_note)
        return ToolOutput(f"Saved the bookmark in {doc.title}.")

    preview = (
        f"Sentence {args.segment_index + 1}\n{current.text}\n\n"
        f"Current bookmark\n{before}\n\nNote after approval\n{after}"
    )
    return ActionPlan(f"Bookmark {doc.title}", preview, apply)


def _setting(ctx: ActionContext, args: Setting) -> ActionPlan:
    before = ctx.services.preferences.get()
    raw = {**before.model_dump(by_alias=True), args.name: args.value}
    updated = Preferences.model_validate(raw, strict=True)
    if args.name == "defaultVoiceId" and not any(
        voice.id == updated.default_voice_id and voice.available for voice in list_voices(ctx.services)
    ):
        raise NotFoundError("Choose an installed reading voice.")

    def apply() -> ToolOutput:
        if ctx.services.preferences.get() != before:
            raise ConflictError("Reading preferences changed. Ask again to review the latest values.")
        ctx.services.preferences.put(updated)
        return ToolOutput("Saved the approved reading preference.")

    names = {
        "defaultVoiceId": "reading voice",
        "playbackRate": "playback speed",
        "pace": "narration pace",
        "autoScroll": "follow along",
        "skipSeconds": "jump interval",
    }
    name = names[args.name]
    return ActionPlan(
        f"Change {name}", f"Change {name} from {before.model_dump(by_alias=True)[args.name]} to {args.value}.", apply
    )


TOOLS = (
    *CHAPTER_TOOLS,
    tool("app_capabilities", "Check which typed local actions TTSNative supports.", "read", ToolInput, _capabilities),
    tool(
        "find_books",
        "Find Library documents and included books by title. Returns a short list without book text.",
        "read",
        FindBooks,
        _books,
    ),
    tool(
        "open_book",
        "Open the exact document in the Library using an ID found by find_books.",
        "confirm",
        BookTarget,
        _book,
    ),
    tool(
        "open_included_book",
        "Open a locally available Explore book by its work ID.",
        "confirm",
        OpenIncluded,
        _included,
    ),
    tool("resume_book", "Resume a Library book from its saved reading position.", "confirm", BookTarget, _resume),
    tool(
        "navigate",
        "Open library, explore, voices, studio, exports, help, settings, write, or a settings pane. "
        "Voice navigation can include an exact supported language.",
        "confirm",
        Navigate,
        _navigate,
    ),
    tool(
        "find_voices", "Find voice IDs by name or language, for example Bella or English (UK).", "read", Find, _voices
    ),
    tool(
        "find_manuscripts", "Find manuscript titles and IDs without reading chapter prose.", "read", Find, _manuscripts
    ),
    tool(
        "manuscript_outline",
        "Find chapter IDs and titles for a manuscript. Specify a chapterNumber to look up that exact chapter.",
        "read",
        ManuscriptOutline,
        _outline,
    ),
    tool("open_manuscript", "Open a known manuscript in Writing Desk.", "confirm", ManuscriptTarget, _open_manuscript),
    tool(
        "create_manuscript", "Create a new manuscript by title and open it.", "confirm", NewManuscript, _new_manuscript
    ),
    tool(
        "edit_chapter",
        "Preview an insertion at the beginning or end of a chapter, or replace the explicitly shared unique selection.",
        "confirm",
        ChapterEdit,
        _edit,
    ),
    tool(
        "list_characters",
        "Find named characters and their assigned voices without sending dialogue text.",
        "read",
        BookTarget,
        _characters,
    ),
    tool(
        "assign_character_voice",
        "Assign an available voice to a character in a known book.",
        "confirm",
        CharacterVoice,
        _character_voice,
    ),
    CORRECT_SPEAKER,
    tool(
        "save_bookmark", "Bookmark a sentence. Omit the note to keep an existing note.", "confirm", Bookmark, _bookmark
    ),
    tool(
        "set_reading_preference",
        "Change one reading preference. Never use for credentials, network or privacy permissions.",
        "confirm",
        Setting,
        _setting,
    ),
)
