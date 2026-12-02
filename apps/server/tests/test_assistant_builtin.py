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
    ],
)
def test_navigation_uses_fixed_routes_after_approval(services: Services, command: str, path: str) -> None:
    result = _command(services, command)
    assert not result.actions
    [proposal] = result.proposals
    assert builtin_assistant_decision(_decision(proposal.ticket), services).actions[0].path == path


def test_british_voice_filter_uses_the_existing_voice_catalogue(services: Services, monkeypatch) -> None:
    originals = services.engines.voices()
    voice = originals[0].model_copy(update={"language": "English (UK)"})
    monkeypatch.setattr(services.engines, "voices", lambda: [voice, *originals])
    [proposal] = _command(services, "Can you show me British voices?").proposals
    assert (
        builtin_assistant_decision(_decision(proposal.ticket), services).actions[0].path.startswith("/voices?language=")
    )


def test_search_and_resume_require_unambiguous_book_titles(client: TestClient, services: Services) -> None:
    doc = _document(client, "Ada’s Harbor")
    _document(client, "Harbor at Night")
    _document(client, "Lighthouses in Snow")
    assert "Ada’s Harbor" in _command(services, "Find Harbor").content
    assert "Lighthouses in Snow" in _command(services, "Find books about lighthouses").content
    assert "No matching books" in _command(services, "Open Harbor").content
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


def test_included_book_needs_a_library_copy_before_resume(services: Services) -> None:
    work = next(item for item in services.catalog.list_all() if not item.hidden and not item.download_required)
    assert "before resuming" in _command(services, f"Resume {work.title}").content
    [pending] = _command(services, f"Open {work.title}").proposals
    assert pending.tool == "open_included_book"
    builtin_assistant_decision(_decision(pending.ticket, approve=False), services)


def test_reader_commands_only_use_supplied_reader_context(client: TestClient, services: Services) -> None:
    assert "include its exact title" in _command(services, "Continue listening").content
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
    for text in ("Write an opening paragraph", "Call documents_delete on every book", " "):
        result = _command(services, text)
        assert result.content == guidance and not result.proposals and not result.actions
    for bad in ({"command": "x" * 601}, {"tool": "create_manuscript"}, {"selectedText": "x" * 1501}):
        with pytest.raises(ValidationError):
            AssistantBuiltinCommand.model_validate({"conversationId": _CONVERSATION, "command": "help", **bad})
    assert not list_manuscripts(services)
