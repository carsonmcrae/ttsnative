# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Resolve common app commands without a local or remote language model.

Scope: Bounded, single-action phrases, local metadata, and the shared approval registry.
Does NOT belong: Model inference, arbitrary commands, generating prose, or direct database writes.
"""

from __future__ import annotations

import re
from typing import Any, cast
from unicodedata import normalize

from pydantic import Field

from ltts.assistant_action_types import ActionContext, AssistantContext, ToolInput
from ltts.assistant_title_matching import BOOK_RESULT_TITLE_LIMIT, title_key
from ltts.assistant_tools import (
    AssistantDecision,
    AssistantProposal,
    AssistantToolReply,
    AssistantToolResult,
    ConversationId,
    decide_assistant_tool,
    run_builtin_action,
)
from ltts.container import Services


class AssistantBuiltinCommand(ToolInput):
    conversation_id: ConversationId
    command: str = Field(min_length=1, max_length=8_128)
    context: AssistantContext | None = None
    selected_text: str = Field(default="", max_length=1_500)


_GUIDANCE = (
    "I can run built-in app commands without a model. Try “Open Library,” “Create a new book called "
    "The Last Kingdom,” “Find Sherlock Holmes,” or “Resume The Adventures of Sherlock Holmes.” "
    "Writing and rewriting prose use the optional local model."
)
_NATURAL_LIMIT = 600
_POLITE = re.compile(
    r"^(?:please[ ,]+|(?:could|can|would|will) you |i(?:['’]d like| would like| want) (?:you )?to )", re.I
)
_CREATE = re.compile(
    r"(?:create|start|make|begin)(?: me)?(?: an?| my)?(?: new)? (?:book|manuscript|novel|draft)"
    r"(?: (called|named|titled|about|on) (.+))?",
    re.I,
)
_CREATE_DESTINATION = re.compile(r" in (?:the )?writing desk$", re.I)
_NAVIGATE = re.compile(r"(?:open(?: up)?|go to|take me to|bring me to|show(?: me)?|switch to) (?:the )?(.+)", re.I)
_SEARCH = re.compile(
    r"(?:search (?:the |my )?library for|search for|look up|"
    r"find(?: me)?(?: (?:a |the )?books? (?:called|named|titled|about))?) (.+)",
    re.I,
)
_OPEN = re.compile(r"open(?: up)? (?:(?:a |the )?book(?: (?:called|named|titled))? )?(.+)", re.I)
_RESUME = re.compile(
    r"(?:resume|continue|carry on|pick up|play)(?: (?:reading|listening)(?: to)?)?"
    r"(?: (.+?))?(?: (?:from )?where i left off)?",
    re.I,
)
_BOOKMARK = re.compile(r"bookmark (?:this|the current) sentence(?: with (?:a )?note (.+))?", re.I)
_CURRENT = {"", "here", "reading", "this", "this book", "the current book", "where i left off", "from where i left off"}
_SCREENS = {
    "library": "library",
    "home": "library",
    "writing desk": "write",
    "voices": "voices",
    "voice library": "voices",
    "voice studio": "studio",
    "settings": "settings",
    "exports": "exports",
    "audiobook exports": "exports",
    "my audiobook exports": "exports",
    "simple tts": "simple-tts",
    "explore": "explore",
    "included books": "explore",
    "help and tutorials": "help",
    "playback settings": "settings-playback",
    "pronunciation settings": "settings-pronunciation",
    "assistant settings": "settings-local-assistant",
    "storage settings": "settings-storage",
    "where can i change the audio cache limit": "settings-storage",
}
_VOICE_LANGUAGE = {"british voices": "English (UK)", "uk voices": "English (UK)", "us voices": "English (US)"}
_QUOTES = {'"': '"', "'": "'", "“": "”", "‘": "’"}


def command_text(value: str | None) -> str:
    if not value:
        return ""
    if quoted_command_text(value):
        return value[1:-1].strip()
    return value


def quoted_command_text(value: str | None) -> bool:
    return bool(value and value[0] in _QUOTES and value.endswith(_QUOTES[value[0]]))


def _new_title(qualifier: str | None, value: str | None) -> str:
    title = command_text(value)
    if not title:
        return "Untitled manuscript"
    if qualifier and qualifier.casefold() in {"about", "on"}:
        if title.islower():
            return " ".join(word[0].upper() + word[1:] for word in title.split())
        return title[0].upper() + title[1:]
    return title


def _reply(outcome: AssistantToolResult | AssistantProposal) -> AssistantToolReply:
    if isinstance(outcome, AssistantProposal):
        return AssistantToolReply(content="Review the proposed action before it runs.", proposals=[outcome])
    return AssistantToolReply(content=outcome.summary, results=[outcome])


class BuiltinCommandTurn:
    def __init__(self, body: AssistantBuiltinCommand, services: Services):
        self.context = ActionContext(services, body.context, body.selected_text)
        self.conversation_id = body.conversation_id

    def dispatch(self, name: str, /, **arguments: Any) -> AssistantToolResult | AssistantProposal:
        return run_builtin_action(self.context, self.conversation_id, name, arguments)

    def run(self, name: str, /, **arguments: Any) -> AssistantToolReply:
        return _reply(self.dispatch(name, **arguments))

    def books(self, title: str, *, resume: bool | None = None) -> AssistantToolReply:
        if not title:
            return AssistantToolReply(content="Enter a title or part of a title to search the Library.")
        lookup = cast(AssistantToolResult, self.dispatch("find_books", query=title, resolve=resume is not None))
        if lookup.status == "failed":
            return _reply(lookup)
        options: list[dict[str, Any]] = (lookup.data or {}).get("books", [])
        if not options:
            return AssistantToolReply(content="No matching books. Try ‘Find’ followed by part of the title.")
        if resume is None:
            matches = "\n".join(f"• {option['title']}" for option in options)
            return AssistantToolReply(content=f"Matching books\n{matches}", results=[lookup])
        return self._open_match(options, resume=resume)

    def _open_match(self, options: list[dict[str, Any]], *, resume: bool) -> AssistantToolReply:
        if resume and len(options) == 2:
            first, second = options
            title = first["title"]
            if len(title) < BOOK_RESULT_TITLE_LIMIT and title_key(title) == title_key(second["title"]):
                local = [item for item in options if "documentId" in item]
                if len(local) == 1:
                    [stored] = local
                    return self.run("resume_book", documentId=stored["documentId"])
        if len(options) > 1:
            matches = "\n".join(f"• {option['title']}" for option in options)
            return AssistantToolReply(
                content=f"More than one book matches. Use the full title or choose a copy in Library.\n{matches}"
            )
        [book] = options
        if "documentId" in book:
            return self.run("resume_book" if resume else "open_book", documentId=book["documentId"])
        outcome = self.run("open_included_book", workId=book["workId"])
        if resume and outcome.proposals:
            outcome.content = "This included book has no saved position. Review the proposal to open it first."
        return outcome

    def read(self, title: str, *, resume: bool, literal: bool = False) -> AssistantToolReply:
        if literal or title.casefold() not in _CURRENT:
            return self.books(title, resume=resume)
        screen = self.context.screen
        if screen is None or screen.document_id is None:
            return AssistantToolReply(content="Open a book first, or include its title in your command.")
        return self.run("resume_book" if resume else "open_book", documentId=screen.document_id)

    def bookmark(self, note: str | None) -> AssistantToolReply:
        screen = self.context.screen
        if screen is None or screen.document_id is None or screen.segment_index is None:
            return AssistantToolReply(content="Open the reader and choose a sentence to bookmark.")
        return self.run("save_bookmark", documentId=screen.document_id, segmentIndex=screen.segment_index, note=note)


def _navigate(turn: BuiltinCommandTurn, label: str) -> AssistantToolReply | None:
    section = _SCREENS.get(label.removesuffix(" page").removesuffix(" screen"))
    if section is not None:
        return turn.run("navigate", section=section)
    if language := _VOICE_LANGUAGE.get(label.removeprefix("all ").removeprefix("my ")):
        return turn.run("navigate", section="voices", language=language)
    return None


def _read_command(turn: BuiltinCommandTurn, command: str) -> AssistantToolReply:
    if matched := _OPEN.fullmatch(command):
        return turn.read(command_text(matched[1]), resume=False, literal=quoted_command_text(matched[1]))
    if matched := _RESUME.fullmatch(command):
        return turn.read(command_text(matched[1]), resume=True, literal=quoted_command_text(matched[1]))
    return AssistantToolReply(content=_GUIDANCE)


def _command_phrase(value: str) -> str:
    command = normalize("NFC", " ".join(value.split())).rstrip(".?!")
    for _ in range(3):
        command = _POLITE.sub("", command, count=1)
    please = "please"
    head, suffix = command[: -len(please)], command[-len(please) :]
    if suffix.casefold() == please and head.endswith((",", " ")):
        return head.rstrip(", ")
    return command


def _create_command(command: str) -> re.Match[str] | None:
    if (ending := _CREATE_DESTINATION.search(command)) and (matched := _CREATE.fullmatch(command[: ending.start()])):
        return matched
    return _CREATE.fullmatch(command)


def builtin_assistant_turn(body: AssistantBuiltinCommand, services: Services) -> AssistantToolReply:
    if len(body.command) > _NATURAL_LIMIT:
        return AssistantToolReply(content="Keep one built-in command under 600 characters, or use a slash command.")
    command = _command_phrase(body.command)
    turn = BuiltinCommandTurn(body, services)
    if matched := _create_command(command):
        return turn.run("create_manuscript", title=_new_title(matched[1], matched[2]))
    if matched := _SEARCH.fullmatch(command):
        return turn.books(command_text(matched[1]))
    if matched := _BOOKMARK.fullmatch(command):
        return turn.bookmark(matched[1])

    nav = _NAVIGATE.fullmatch(command)
    if outcome := _navigate(turn, (nav[1] if nav else command).casefold()):
        return outcome
    return _read_command(turn, command)


def builtin_assistant_decision(body: AssistantDecision, services: Services) -> AssistantToolReply:
    return decide_assistant_tool(services, body, scope="builtin")
