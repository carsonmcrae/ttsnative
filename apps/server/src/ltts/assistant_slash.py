# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Expose validated TTSNative actions as discoverable built-in slash commands.

Scope: A typed catalog, explicit command syntax, and readable local tool results.
Does NOT belong: Model inference, arbitrary routes or commands, or approval decisions.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any, get_args
from unicodedata import normalize

from pydantic import Field

from ltts.agent.schemas import NavigationRequest
from ltts.assistant_action_types import Tool
from ltts.assistant_actions import TOOLS
from ltts.assistant_builtin import AssistantBuiltinCommand, BuiltinCommandTurn, command_text, quoted_command_text
from ltts.assistant_tools import AssistantToolReply
from ltts.common import ApiModel
from ltts.container import Services
from ltts.manuscripts import list_manuscripts

_COMMAND = re.compile(r"/([a-z][a-z0-9-]{0,47})(?:\s+(.*))?", re.ASCII | re.IGNORECASE | re.DOTALL)
_MAX_ARGUMENT_JSON = 8_000
_UNKNOWN = "Unknown slash command. Type / to browse the available commands."
_WRITING_DESK = "Writing Desk"
_READING_GROUP = "Reading & library"
_VOICE_GROUP = "Voices & casting"
_SEARCH_TEXT = "[search text]"
_TITLE = "[title]"
_JSON_ARGUMENTS = "[JSON arguments]"


class AssistantCommandEntry(ApiModel):
    id: str
    label: str
    description: str
    insert_text: str
    requires_approval: bool
    usage: str | None = None
    group: str
    aliases: list[str] = Field(default_factory=list)


class AssistantCommandCatalog(ApiModel):
    commands: list[AssistantCommandEntry]


@dataclass(frozen=True)
class _Action:
    entry: AssistantCommandEntry
    tool_name: str
    placeholder: str = ""
    section: str | None = None


_NAVIGATION_LABELS = {
    "explore": "Explore included books",
    "simple-tts": "Simple TTS",
    "studio": "Voice Studio",
    "write": _WRITING_DESK,
    "help": "Help & Tutorials",
    "settings-dialogue": "Dialogue recognition",
    "settings-engines": "Engines & models",
    "settings-included-books": "Included book settings",
    "settings-music-effects": "Music & sound effects",
    "settings-backup-recovery": "Backup & recovery",
    "settings-lan": "Phones & tablets",
    "settings-audiobookshelf": "Audiobookshelf",
    "settings-speech-api": "Speech API",
    "settings-local-assistant": "Assistant settings",
}
_NAVIGATION_ALIASES = {
    "library": ("home",),
    "explore": ("included-books",),
    "studio": ("voice-studio",),
    "voices": ("voice-library",),
    "write": ("writing-desk",),
    "help": ("tutorials", "help-and-tutorials"),
    "settings-playback": ("playback-settings",),
    "settings-pronunciation": ("pronunciation-settings",),
    "settings-engines": ("manage-engines", "install-voice-engine"),
    "settings-storage": ("manage-storage",),
    "settings-music-effects": ("music-and-sound-effects", "import-music"),
    "settings-backup-recovery": ("backup", "restore-backup"),
    "settings-lan": ("phones-and-tablets", "pair-device"),
    "settings-local-assistant": ("assistant-settings",),
    "settings-optional-components": ("optional-components",),
}
_TOOL_DETAILS: dict[str, tuple[str, str, tuple[str, ...]]] = {
    "app_capabilities": ("App actions", "", ("commands",)),
    "navigate": ("Navigation", "[section]", ("go",)),
    "find_books": (_READING_GROUP, _SEARCH_TEXT, ("find", "search-books")),
    "open_book": (_READING_GROUP, _TITLE, ("open", "reader")),
    "open_included_book": (_READING_GROUP, "[work ID]", ()),
    "resume_book": (_READING_GROUP, _TITLE, ("resume", "play")),
    "book_outline": (_READING_GROUP, _JSON_ARGUMENTS, ("book-chapters",)),
    "save_bookmark": (_READING_GROUP, "[note]", ("bookmark",)),
    "find_manuscripts": (_WRITING_DESK, _SEARCH_TEXT, ("search-manuscripts",)),
    "manuscript_outline": (_WRITING_DESK, _JSON_ARGUMENTS, ("manuscript-chapters",)),
    "open_manuscript": (_WRITING_DESK, _TITLE, ("open-draft",)),
    "create_manuscript": (_WRITING_DESK, _TITLE, ("new-manuscript", "new-book")),
    "edit_chapter": (_WRITING_DESK, _JSON_ARGUMENTS, ()),
    "find_voices": (_VOICE_GROUP, _SEARCH_TEXT, ("search-voices",)),
    "list_characters": (_VOICE_GROUP, _JSON_ARGUMENTS, ("cast",)),
    "assign_character_voice": (_VOICE_GROUP, _JSON_ARGUMENTS, ()),
    "correct_speaker": (_VOICE_GROUP, "[speaker]", ()),
    "set_chapter_voice": (_VOICE_GROUP, _JSON_ARGUMENTS, ("chapter-voice",)),
    "set_reading_preference": ("Settings", _JSON_ARGUMENTS, ("reading-preference",)),
}
_FRIENDLY_USAGE = {
    "navigate": "Enter a section name such as library or settings-playback.",
    "find_books": "Enter part of a book title.",
    "open_book": "Enter a book title or omit it to open the current book.",
    "resume_book": "Enter a book title or omit it to resume the current book.",
    "open_included_book": "Enter a work ID from /find-books.",
    "book_outline": "Open a book, then use /book-outline for the current book.",
    "save_bookmark": "Choose a reader sentence and enter a note, or omit it to retain the existing note.",
    "find_manuscripts": "Enter part of a manuscript title.",
    "open_manuscript": "Enter the exact manuscript title or omit it to open the current manuscript.",
    "manuscript_outline": "Open a manuscript, then use /manuscript-outline for the current draft.",
    "create_manuscript": "Enter a title. Omit it to create an untitled manuscript.",
    "edit_chapter": "Use /manuscript-outline to find a chapter. Position can be beginning, end, or replace_selection.",
    "find_voices": "Enter a voice name, language, or engine.",
    "list_characters": "Open a book, then use /list-characters for its cast list.",
    "assign_character_voice": "Use /list-characters for the character and /find-voices for the installed voice ID.",
    "correct_speaker": "Choose a reader sentence and enter the speaker’s name. Use JSON to target an exact quote.",
    "set_chapter_voice": "Use /book-outline and /find-voices to find IDs. Use null to clear the voice.",
    "set_reading_preference": 'For example {"name":"playbackRate","value":1.25}.',
}


def _usage(tool: Tool) -> str | None:
    required = tuple(tool.parameters.get("required", ()))
    optional = ", ".join(name for name in tool.parameters.get("properties", ()) if name not in required)
    hints = [_FRIENDLY_USAGE.get(tool.name, "")]
    if required:
        hints.append(f"JSON required fields · {', '.join(required)}.")
    if optional:
        hints.append(f"JSON optional fields · {optional}.")
    return " ".join(filter(None, hints)) or None


def _tool_action(tool: Tool) -> _Action:
    slug = tool.name.replace("_", "-")
    group, placeholder, aliases = _TOOL_DETAILS.get(tool.name, ("App actions", _JSON_ARGUMENTS, ()))
    label = tool.name.replace("_", " ").capitalize()
    return _Action(
        AssistantCommandEntry(
            id=slug,
            label=label,
            description=tool.description,
            insert_text=f"/{slug} {placeholder}".rstrip(),
            requires_approval=tool.access == "confirm",
            usage=_usage(tool),
            group=group,
            aliases=list(aliases),
        ),
        tool.name,
        placeholder,
    )


def _navigation_action(section: str) -> _Action:
    label = _NAVIGATION_LABELS.get(section, section.removeprefix("settings-").replace("-", " ").capitalize())
    return _Action(
        AssistantCommandEntry(
            id=section,
            label=f"Open {label}",
            description=f"Navigate to {label}.",
            insert_text=f"/{section}",
            requires_approval=True,
            group="Settings" if section.startswith("settings") else "Navigation",
            aliases=list(_NAVIGATION_ALIASES.get(section, ())),
        ),
        "navigate",
        section=section,
    )


_ACTIONS = (
    *(_tool_action(tool) for tool in TOOLS),
    *(_navigation_action(section) for section in get_args(NavigationRequest.model_fields["section"].annotation)),
)
_ACTION_BY_SLUG = {slug: action for action in _ACTIONS for slug in (action.entry.id, *action.entry.aliases)}


def assistant_command_catalog() -> AssistantCommandCatalog:
    return AssistantCommandCatalog(commands=[action.entry.model_copy(deep=True) for action in _ACTIONS])


def _unique_object(items: list[tuple[str, Any]]) -> dict[str, Any]:
    result = dict(items)
    if len(result) != len(items):
        raise ValueError("Duplicate JSON field")
    return result


def _reject_constant(value: str) -> None:
    raise ValueError(value)


def _json_arguments(value: str) -> dict[str, Any] | None:
    if len(value) > _MAX_ARGUMENT_JSON:
        return None
    try:
        result = json.loads(value, object_pairs_hook=_unique_object, parse_constant=_reject_constant)
        json.dumps(result, ensure_ascii=False, allow_nan=False).encode("utf-8")
    except (ValueError, RecursionError):
        return None
    return result if isinstance(result, dict) else None


def _hint(action: _Action, guidance: str = "") -> AssistantToolReply:
    instruction = guidance or f"Use {action.entry.insert_text}."
    return AssistantToolReply(content=f"{instruction} {action.entry.usage or ''}".strip())


def _manuscript(turn: BuiltinCommandTurn, title: str) -> AssistantToolReply:
    screen = turn.context.screen
    if not title:
        if screen is not None and screen.manuscript_id is not None:
            return turn.run("open_manuscript", manuscriptId=screen.manuscript_id)
        return AssistantToolReply(content="Open a manuscript first, or enter its exact title.")
    key = _title_key(title)
    drafts = [draft.id for draft in list_manuscripts(turn.context.services) if _title_key(draft.title) == key]
    if not drafts:
        return AssistantToolReply(content="No manuscript has that exact title. Try /find-manuscripts to search.")
    if len(drafts) != 1:
        return AssistantToolReply(content="More than one manuscript has that title. Choose one in Writing Desk.")
    return turn.run("open_manuscript", manuscriptId=drafts[0])


def _title_key(value: str) -> str:
    return " ".join(normalize("NFKC", value).replace("’", "'").split()).casefold()


def _navigate(turn: BuiltinCommandTurn, value: str, action: _Action) -> AssistantToolReply:
    section = _ACTION_BY_SLUG.get("-".join(value.lower().split()))
    if section is None or section.section is None:
        return _hint(action, "Choose a named section in the slash menu.")
    return turn.run("navigate", section=section.section)


_SCALAR_ARGUMENTS = {
    "find_voices": "query",
    "find_manuscripts": "query",
    "open_included_book": "workId",
}
_CONTEXT_ARGUMENTS = {
    "book_outline": ("documentId", "document_id"),
    "manuscript_outline": ("manuscriptId", "manuscript_id"),
    "list_characters": ("documentId", "document_id"),
}


def _contextual(turn: BuiltinCommandTurn, action: _Action, value: str) -> AssistantToolReply:
    name = action.tool_name
    screen = turn.context.screen
    if (
        screen is not None
        and name == "correct_speaker"
        and value
        and screen.document_id is not None
        and screen.segment_index is not None
    ):
        return turn.run(name, documentId=screen.document_id, segmentIndex=screen.segment_index, speaker=value)
    if screen is not None and not value and name in _CONTEXT_ARGUMENTS:
        field, attr = _CONTEXT_ARGUMENTS[name]
        if target := getattr(screen, attr):
            return turn.run(name, **{field: target})
    return _hint(action)


_PLAIN_HANDLERS: dict[str, Callable[[BuiltinCommandTurn, str], AssistantToolReply]] = {
    "find_books": BuiltinCommandTurn.books,
    "create_manuscript": lambda turn, value: turn.run("create_manuscript", title=value or "Untitled manuscript"),
    "open_manuscript": _manuscript,
    "save_bookmark": lambda turn, value: turn.bookmark(value or None),
}


def _plain_arguments(turn: BuiltinCommandTurn, action: _Action, raw: str) -> AssistantToolReply:
    name = action.tool_name
    value = command_text(raw)
    if name in ("open_book", "resume_book"):
        return turn.read(value, resume=name == "resume_book", literal=quoted_command_text(raw))
    if handler := _PLAIN_HANDLERS.get(name):
        return handler(turn, value)
    if name == "navigate":
        return _navigate(turn, value, action)
    if value and name in _SCALAR_ARGUMENTS:
        return turn.run(name, **{_SCALAR_ARGUMENTS[name]: value})
    if not value and name == "app_capabilities":
        return turn.run(name)
    return _contextual(turn, action, value)


_RESULT_FIELDS: dict[str, tuple[str, tuple[str, ...]]] = {
    "books": ("title", ("documentId", "workId")),
    "manuscripts": ("title", ("manuscriptId",)),
    "voices": ("name", ("voiceId", "language")),
    "chapters": ("title", ("chapterId", "sectionIndex", "number")),
    "characters": ("name", ("voiceId", "lines")),
    "tools": ("name", ("access",)),
}


def _display_row(row: Mapping[str, Any], label: str, keys: tuple[str, ...]) -> str:
    parts = [str(row[label]), *(f"{key} {row[key]}" for key in keys if row.get(key) is not None)]
    return "• " + " · ".join(parts)


def _show_read_results(reply: AssistantToolReply) -> AssistantToolReply:
    for result in reply.results:
        for key, (label, fields) in _RESULT_FIELDS.items():
            rows = (result.data or {}).get(key)
            if not isinstance(rows, list):
                continue
            lines = [_display_row(row, label, fields) for row in rows]
            content = result.summary + ("\n" + "\n".join(lines) if lines else " No results.")
            return reply.model_copy(update={"content": content})
    return reply


def _run(turn: BuiltinCommandTurn, action: _Action, value: str) -> AssistantToolReply:
    if action.section is not None:
        return (
            _hint(action, f"Use /{action.entry.id} without arguments.")
            if value
            else turn.run("navigate", section=action.section)
        )
    if value and value == action.placeholder:
        return _hint(action, "Replace the bracketed placeholder with your own value.")
    if value.startswith(("{", "[")):
        arguments = _json_arguments(value)
        if arguments is None:
            return _hint(action, "Enter one JSON object with unique field names.")
        return turn.run(action.tool_name, **arguments)
    return _plain_arguments(turn, action, value)


def run_assistant_slash(body: AssistantBuiltinCommand, services: Services) -> AssistantToolReply:
    matched = _COMMAND.fullmatch(body.command.strip())
    if matched is None or (action := _ACTION_BY_SLUG.get(matched[1].lower())) is None:
        return AssistantToolReply(content=_UNKNOWN)
    reply = _run(BuiltinCommandTurn(body, services), action, (matched[2] or "").strip())
    return _show_read_results(reply)
