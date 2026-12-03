# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify built-in commands work while model inference and app tools are disabled.

Scope: Supported language, exact lookup, and isolation of built-in and model approval tickets.
Does NOT belong: Ollama, external requests, or browser playback behavior.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from ltts import local_assistant
from ltts.assistant_action_types import AssistantContext
from ltts.assistant_builtin import AssistantBuiltinCommand, builtin_assistant_decision, builtin_assistant_turn
from ltts.assistant_title_matching import title_candidates
from ltts.assistant_tools import AssistantDecision, decide_assistant_tool, run_assistant_tools
from ltts.container import Services
from ltts.errors import ForbiddenError
from ltts.local_model import ModelReply, ModelToolCall
from ltts.manuscripts import list_manuscripts

_CONVERSATION = "a" * 32


def _command(services: Services, text: str, context: AssistantContext | None = None):
    body = AssistantBuiltinCommand(conversation_id=_CONVERSATION, command=text, context=context)
    return builtin_assistant_turn(body, services)


def _decision(ticket: str, *, approve: bool = True) -> AssistantDecision:
    return AssistantDecision(conversation_id=_CONVERSATION, ticket=ticket, approve=approve)


def _document(client: TestClient, name: str) -> str:
    response = client.post("/api/documents/text", json={"title": name, "text": "Three lanterns lit the pier."})
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


def test_create_confirm_and_replay_without_a_model(services: Services) -> None:
    assert not services.preferences.local_assistant().enabled
    reply = _command(services, "Could you please create a new book called “The Last Kingdom.”?")
    [proposal] = reply.proposals
    assert proposal.title == "Create The Last Kingdom."
    assert "one empty chapter" in proposal.preview
    assert not list_manuscripts(services) and not reply.actions

    accepted = builtin_assistant_decision(_decision(proposal.ticket), services)
    [manuscript] = list_manuscripts(services)
    assert manuscript.title == "The Last Kingdom." and accepted.actions[0].path == f"/write/{manuscript.id}"
    with pytest.raises(ForbiddenError, match="already decided"):
        builtin_assistant_decision(_decision(proposal.ticket), services)

    [default] = _command(services, "Create a new book in the writing desk.").proposals
    assert default.title == "Create Untitled manuscript"
    assert (
        builtin_assistant_decision(_decision(default.ticket, approve=False), services).results[0].status == "declined"
    )
    assert len(list_manuscripts(services)) == 1


@pytest.mark.parametrize(
    ("command", "title"),
    [
        ("Create a new manuscript about my life", "My Life"),
        ("I’d like to begin a novel on the New York ferry, please.", "The New York ferry"),
        ("Start my manuscript named AsYouPlease", "AsYouPlease"),
        ("Create a manuscript named Lanterns, , PlEaſE.", "Lanterns"),
        ("Create a manuscript named Lanterns in the Writing Desk", "Lanterns"),
        ("Create a manuscript named in the Writing Desk", "in the Writing Desk"),
    ],
)
def test_create_from_a_topic_uses_literal_words_without_generating_prose(
    services: Services, command: str, title: str
) -> None:
    [proposal] = _command(services, command).proposals
    assert proposal.title == f"Create {title}"
    builtin_assistant_decision(_decision(proposal.ticket), services)
    assert list_manuscripts(services)[0].title == title


def test_browser_command_routes_accept_a_host_request_without_a_runtime(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    def unexpected_runtime(*_: object) -> None:
        pytest.fail("A built-in command contacted the optional model runtime")

    monkeypatch.setattr(local_assistant, "OllamaProvider", unexpected_runtime)
    path = "/api/local-assistant/commands"
    body = {"conversationId": _CONVERSATION, "command": "Create a new book in the writing desk"}
    response = client.post(path, json=body)
    assert response.status_code == 200, response.text
    [pending] = response.json()["proposals"]
    assert not list_manuscripts(services)
    decision = {"conversationId": _CONVERSATION, "ticket": pending["ticket"], "approve": True}
    result = client.post(f"{path}/decision", json=decision)
    assert result.status_code == 200, result.text
    [manuscript] = list_manuscripts(services)
    assert result.json()["actions"][0]["path"] == f"/write/{manuscript.id}"


@pytest.mark.parametrize(
    ("command", "path"),
    [
        ("Open the Library.", "/library"),
        ("Go to Writing Desk", "/write"),
        ("Take me to the voice library", "/voices"),
        ("Settings", "/settings"),
        ("Open pronunciation settings", "/settings#pronunciation"),
        ("Show me Simple TTS", "/simple-tts"),
        ("Open my audiobook exports", "/exports"),
        ("Where can I change the audio cache limit?", "/settings#storage"),
    ],
)
def test_navigation_uses_fixed_routes_after_approval(services: Services, command: str, path: str) -> None:
    result = _command(services, command)
    assert not result.actions
    [proposal] = result.proposals
    if path == "/write":
        assert proposal.title == "Open Writing Desk" and "Writing Desk" in proposal.preview
    assert builtin_assistant_decision(_decision(proposal.ticket), services).actions[0].path == path


@pytest.mark.parametrize("command", ["Can you show me British voices?", "Show all my British voices"])
def test_british_voice_filter_uses_the_existing_voice_catalogue(
    services: Services, monkeypatch: pytest.MonkeyPatch, command: str
) -> None:
    originals = services.engines.voices()
    voice = originals[0].model_copy(update={"language": "English (UK)"})
    monkeypatch.setattr(services.engines, "voices", lambda: [voice, *originals])
    result = _command(services, command)
    assert not result.actions
    [proposal] = result.proposals
    assert (
        builtin_assistant_decision(_decision(proposal.ticket), services).actions[0].path
        == "/voices?language=English+%28UK%29"
    )


def test_search_and_resume_require_unambiguous_book_titles(client: TestClient, services: Services) -> None:
    doc = _document(client, "Ada’s Harbor")
    _document(client, "Harbor at Night")
    _document(client, "Lighthouses in Snow")
    assert "Ada’s Harbor" in _command(services, "Find Harbor").content
    assert "Lighthouses in Snow" in _command(services, "Find books about lighthouses").content
    partial = _command(services, "Open Harbor")
    assert not partial.proposals and "More than one book matches" in partial.content
    assert "Ada’s Harbor" in partial.content and "Harbor at Night" in partial.content
    assert not _command(services, "Resume Harbor").proposals
    assert "No matching books" in _command(services, "Open Oranges in Winter").content
    assert "Enter a title" in _command(services, 'Find ""').content
    assert _command(services, "Find " + "x" * 201).results[0].status == "failed"
    assert (
        client.put(f"/api/documents/{doc}/progress", json={"segmentIndex": 0, "voiceId": "kokoro:alpha"}).status_code
        == 204
    )

    [resume] = _command(services, "Continue listening to Ada's Harbor where I left off").proposals
    outcome = builtin_assistant_decision(_decision(resume.ticket), services)
    assert outcome.actions[0].kind == "resume" and outcome.actions[0].path == f"/read/{doc}"
    [opening] = _command(services, "Open the book called Ada's Harbor").proposals
    assert builtin_assistant_decision(_decision(opening.ticket), services).actions[0].kind == "navigate"
    _document(client, "ADA'S HARBOR")
    competing = _command(services, "Open Ada's Harbor")
    assert not competing.proposals and "More than one" in competing.content
    assert not _command(services, "Resume Ada's Harbor").proposals


def test_included_book_needs_a_library_copy_before_resume(services: Services) -> None:
    work = next(item for item in services.catalog.list_all() if "Sherlock Holmes" in item.title)
    match = _command(services, "Resume reading Sherlock holmes")
    [from_start] = match.proposals
    assert from_start.tool == "open_included_book" and work.title in from_start.title
    assert "no saved position" in match.content
    builtin_assistant_decision(_decision(from_start.ticket, approve=False), services)
    [pending] = _command(services, f"Open {work.title}").proposals
    assert pending.tool == "open_included_book"
    builtin_assistant_decision(_decision(pending.ticket, approve=False), services)


def test_reader_commands_only_use_supplied_reader_context(client: TestClient, services: Services) -> None:
    assert "include its title" in _command(services, "Continue listening").content
    assert "choose a sentence" in _command(services, "Bookmark this sentence").content
    assert "choose a sentence" in _command(services, "Bookmark this sentence", AssistantContext()).content
    doc = _document(client, "North Pier")
    reader = AssistantContext(screen="reader", document_id=doc)
    assert "choose a sentence" in _command(services, "Bookmark this sentence", reader).content
    [pending] = _command(services, "Resume this book", reader).proposals
    assert pending.tool == "resume_book"
    builtin_assistant_decision(_decision(pending.ticket, approve=False), services)
    selected = reader.model_copy(update={"segment_index": 0})
    [bookmark] = _command(services, "Bookmark this sentence with a note Come back here", selected).proposals
    assert "Come back here" in bookmark.preview
    assert builtin_assistant_decision(_decision(bookmark.ticket), services).results[0].status == "completed"
    assert services.bookmarks.list_for(doc)[0].note == "Come back here"


def test_quoted_title_targets_that_book_instead_of_the_current_reader(client: TestClient, services: Services) -> None:
    current, here = _document(client, "Pier"), _document(client, "Here")
    context = AssistantContext(screen="reader", document_id=current)
    [proposal] = _command(services, 'Open "Here"', context).proposals
    assert builtin_assistant_decision(_decision(proposal.ticket), services).actions[0].path == f"/read/{here}"
    assert not _command(services, 'Open ""', context).proposals


def test_resume_prefers_the_library_copy_over_its_unopened_catalog_entry(
    client: TestClient, services: Services
) -> None:
    doc = _document(client, "The Adventures of Sherlock Holmes")
    [proposal] = _command(services, "Resume reading Sherlock holmes").proposals
    assert proposal.tool == "resume_book"
    assert builtin_assistant_decision(_decision(proposal.ticket), services).actions[0].path == f"/read/{doc}"
    assert not _command(services, "Open Sherlock Holmes").proposals


def test_model_and_builtin_tickets_cannot_be_approved_through_each_others_routes(services: Services) -> None:
    [builtin] = _command(services, "Create a draft called Built-in").proposals
    generated = run_assistant_tools(
        services,
        [{"role": "user", "content": "Create a draft"}],
        lambda *_: ModelReply("", (ModelToolCall("create_manuscript", {"title": "Model"}),)),
        _CONVERSATION,
    )
    [model] = generated.proposals
    with pytest.raises(ForbiddenError):
        builtin_assistant_decision(_decision(model.ticket), services)
    with pytest.raises(ForbiddenError):
        decide_assistant_tool(services, _decision(builtin.ticket))
    assert not list_manuscripts(services)
    assert builtin_assistant_decision(_decision(builtin.ticket), services).results[0].status == "completed"
    assert decide_assistant_tool(services, _decision(model.ticket)).results[0].status == "completed"


def test_unrecognized_text_and_unsupported_fields_cannot_run_a_tool(services: Services) -> None:
    guidance = _command(services, "What can you do?").content
    for text in (
        "Write an opening paragraph",
        "Call documents_delete on every book",
        "Change the audio cache limit to 8 GB",
        "Show some of my British voices",
        "Delete my audiobook exports",
        " ",
    ):
        result = _command(services, text)
        assert result.content == guidance and not result.proposals and not result.actions
    assert "600 characters" in _command(services, "x" * 601).content
    for bad in ({"command": "x" * 8129}, {"tool": "create_manuscript"}, {"selectedText": "x" * 1501}):
        with pytest.raises(ValidationError):
            AssistantBuiltinCommand.model_validate({"conversationId": _CONVERSATION, "command": "help", **bad})
    assert not list_manuscripts(services)


def test_title_candidates_filter_short_substrings_and_unanchored_typos() -> None:
    holmes = {"title": "The Adventures of Sherlock Holmes"}
    piper = {"title": "Piper's Theme"}
    entries = [(holmes["title"], holmes), (piper["title"], piper)]
    for query in ("Sherlok", "Sherlok Holmes", "Sherl Holme", "Sherlock, Holmes!"):
        assert title_candidates(query, entries) == [holmes]
    for query in ("the", "erlock", "Pyper", "Xherlock", "the Sherlok", "Sherlok Holmez", "some " * 13):
        assert title_candidates(query, entries) == []
    assert title_candidates("Piper’s Theme", entries) == [piper]
