# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Exercise the built-in slash catalog and real validated application actions.

Scope: Command arguments, shared owner approval, and compact read results.
Does NOT belong: Model inference, network APIs, or browser interactions after approval.
"""

from __future__ import annotations

import json
from typing import get_args

import pytest
from fastapi.testclient import TestClient

from ltts.agent.schemas import NavigationRequest
from ltts.assistant_action_types import AssistantContext
from ltts.assistant_actions import TOOLS
from ltts.assistant_builtin import AssistantBuiltinCommand, builtin_assistant_decision
from ltts.assistant_slash import assistant_command_catalog, run_assistant_slash
from ltts.assistant_tools import AssistantDecision, AssistantToolReply
from ltts.container import Services
from ltts.errors import ForbiddenError
from ltts.manuscripts import get_manuscript, list_manuscripts

_OWNER = "c" * 32
_SECTIONS = get_args(NavigationRequest.model_fields["section"].annotation)


def _slash(
    services: Services, command: str, context: AssistantContext | None = None, selection: str = ""
) -> AssistantToolReply:
    return run_assistant_slash(
        AssistantBuiltinCommand(conversation_id=_OWNER, command=command, context=context, selected_text=selection),
        services,
    )


def _approve(services: Services, pending: AssistantToolReply, *, approve: bool = True) -> AssistantToolReply:
    [proposal] = pending.proposals
    return builtin_assistant_decision(
        AssistantDecision(conversation_id=_OWNER, ticket=proposal.ticket, approve=approve), services
    )


def _book(client: TestClient, title: str = "Winter Harbour") -> str:
    response = client.post("/api/documents/text", json={"title": title, "text": "“The tide is out,” said Ada."})
    assert response.status_code == 201
    return str(response.json()["id"])


def test_catalog_mirrors_every_tool_schema_and_named_section() -> None:
    entries = assistant_command_catalog().commands
    tools = {tool.name.replace("_", "-"): tool for tool in TOOLS}
    assert {entry.id for entry in entries} == set(tools) | set(_SECTIONS)
    aliases = [name for entry in entries for name in [entry.id, *entry.aliases]]
    assert len(aliases) == len(set(aliases))
    for entry in entries:
        assert entry.insert_text.startswith("/" + entry.id) and entry.description and entry.label and entry.group
        if entry.id in tools:
            schema = tools[entry.id]
            assert entry.requires_approval is (schema.access == "confirm")
            for name in schema.parameters.get("required", []):
                assert name in (entry.usage or "")
        else:
            assert entry.requires_approval
    [bookmark] = [entry for entry in entries if entry.id == "save-bookmark"]
    assert "note" in (bookmark.usage or "") and bookmark.aliases == ["bookmark"]
    bookmark.aliases.append("tampered")
    assert "tampered" not in {alias for entry in assistant_command_catalog().commands for alias in entry.aliases}
    item = assistant_command_catalog().model_dump()["commands"][0]
    assert {"insertText", "requiresApproval", "aliases"} <= set(item)


def test_browser_catalog_and_command_use_the_same_typed_route(client: TestClient, services: Services) -> None:
    path = "/api/local-assistant/commands"
    catalog = client.get(path + "/catalog")
    assert catalog.status_code == 200
    [reading] = [entry for entry in catalog.json()["commands"] if entry["id"] == "settings-playback"]
    assert reading["insertText"] == "/settings-playback" and reading["requiresApproval"]
    request = {"conversationId": _OWNER, "command": reading["insertText"]}
    assert not services.preferences.local_assistant().enabled
    proposed = client.post(path, json=request)
    assert proposed.status_code == 200 and not proposed.json()["actions"]
    [proposal] = proposed.json()["proposals"]
    applied = client.post(
        path + "/decision",
        json={
            "conversationId": _OWNER,
            "ticket": proposal["ticket"],
            "approve": True,
        },
    )
    assert applied.status_code == 200 and applied.json()["actions"][0]["path"] == "/settings#playback"


@pytest.mark.parametrize("section", _SECTIONS)
def test_all_named_sections_propose_exact_validated_navigation(services: Services, section: str) -> None:
    reply = _slash(services, "/" + section)
    assert not reply.actions
    approved = _approve(services, reply)
    path = "/settings#" + section.removeprefix("settings-") if section.startswith("settings-") else "/" + section
    assert approved.actions[0].path == path


def test_owner_aliases_open_settings_and_never_launch_a_side_effect(services: Services) -> None:
    original = services.preferences.get()
    aliases = {
        "/restore-backup": "/settings#backup-recovery",
        "/pair-device": "/settings#lan",
        "/install-voice-engine": "/settings#engines",
        "/import-music": "/settings#music-effects",
        "/GO pronunciation settings": "/settings#pronunciation",
        '/navigate {"section":"voices"}': "/voices",
    }
    for command, path in aliases.items():
        pending = _slash(services, command)
        assert not pending.actions and pending.proposals[0].tool == "navigate"
        assert _approve(services, pending).actions[0].path == path
    assert services.preferences.get() == original


@pytest.mark.parametrize("command", ["/", "/shell whoami", "/edit_chapter {}", "/http://site", "library"])
def test_unknown_or_unregistered_commands_are_not_executed(services: Services, command: str) -> None:
    result = _slash(services, command)
    assert "Unknown slash command" in result.content and not result.proposals and not result.actions


@pytest.mark.parametrize(
    "args",
    [
        "{malformed",
        "[]",
        '{"title":"Unreviewed","title":"Another"}',
        '{"title":{"nested":1,"nested":2}}',
        '{"title":NaN}',
        '{"title":1e9000}',
        '{"title":"\\ud800"}',
        '{"title":"' + "z" * 8_001 + '"}',
    ],
)
def test_bounded_strict_json_rejects_ambiguous_or_invalid_objects(services: Services, args: str) -> None:
    result = _slash(services, f"/new-book {args}")
    assert "Enter one JSON object" in result.content
    assert not result.proposals and not list_manuscripts(services)


def test_placeholders_and_extra_navigation_arguments_give_useful_usage(services: Services) -> None:
    hints = {
        "/new-book [title]": "Replace the bracketed placeholder",
        "/set-chapter-voice [JSON arguments]": "Use /book-outline",
        "/navigate https://example.org": "Choose a named section",
        "/navigate new-book": "Choose a named section",
        "/settings extra": "without arguments",
        "/app-capabilities unknown": "Use /app-capabilities",
        "/edit-chapter": "manuscriptId, chapterId, position, text",
        "/list-characters": "Open a book",
    }
    for command, expected in hints.items():
        result = _slash(services, command)
        assert expected in result.content and not result.proposals
    assert not list_manuscripts(services)


@pytest.mark.parametrize("extra", [{"unexpected": "data"}, {"self": "unexpected"}, {"name": "unexpected"}])
def test_json_arguments_always_reuse_tool_validation(services: Services, extra: dict[str, str]) -> None:
    result = _slash(services, "/create-manuscript " + json.dumps({"title": "No mutation", **extra}))
    assert result.results[0].status == "failed" and not result.proposals
    assert not list_manuscripts(services)


def test_structured_preferences_require_a_confirmation_and_reject_replay(services: Services) -> None:
    original = services.preferences.get().playback_rate
    pending = _slash(services, '/reading-preference {"name":"playbackRate","value":1.3}')
    assert services.preferences.get().playback_rate == original
    assert _approve(services, pending).results[0].status == "completed"
    assert services.preferences.get().playback_rate == 1.3
    with pytest.raises(ForbiddenError, match="already decided"):
        _approve(services, pending)


def test_quoted_titles_still_require_approval_and_use_existing_navigation(services: Services) -> None:
    test_title = "Hal’s “Winter”"
    pending = _slash(services, f"/NEW-MANUSCRIPT “{test_title}”")
    assert not list_manuscripts(services)
    assert _approve(services, pending).actions[0].path.startswith("/write/")
    [manuscript] = list_manuscripts(services)
    assert manuscript.title == test_title
    find = _slash(services, "/search-manuscripts Winter")
    assert f"manuscriptId {manuscript.id}" in find.content
    opened = _slash(services, '/open-draft "Hal\'s “Winter”"')
    assert _approve(services, opened).actions[0].path == f"/write/{manuscript.id}"
    context = AssistantContext(screen="write", manuscript_id=manuscript.id)
    assert _approve(services, _slash(services, "/open-manuscript", context)).actions[0].path.endswith(manuscript.id)
    assert "No manuscript" in _slash(services, "/open-manuscript nonexistent").content
    assert "Open a manuscript first" in _slash(services, "/open-manuscript").content
    _approve(services, _slash(services, f"/create-manuscript {test_title}"))
    assert "More than one manuscript" in _slash(services, f"/open-manuscript {test_title}").content


def test_json_chapter_edit_uses_the_full_existing_limit(services: Services) -> None:
    _approve(services, _slash(services, "/create-manuscript"))
    [draft] = list_manuscripts(services)
    item = get_manuscript(draft.id, services)
    [chapter] = item.chapters
    ctx = AssistantContext(screen="write", manuscript_id=draft.id, chapter_id=chapter.id)
    outline = _slash(services, "/manuscript-chapters", ctx)
    assert f"chapterId {chapter.id}" in outline.content
    target = {"manuscriptId": draft.id, "chapterId": chapter.id, "position": "end"}
    full_text = "The wave " + "x" * 3_991
    preview = _slash(services, "/edit-chapter " + json.dumps({**target, "text": full_text}))
    assert get_manuscript(draft.id, services).chapters[0].text == ""
    assert _approve(services, preview).results[0].status == "completed"
    assert get_manuscript(draft.id, services).chapters[0].text == full_text


def test_title_lookup_and_contextual_reader_tools_share_live_records(client: TestClient, services: Services) -> None:
    book = _book(client)
    context = AssistantContext(screen="reader", document_id=book, segment_index=0)
    search = _slash(services, "/find Harbour")
    assert f"documentId {book}" in search.content
    assert _approve(services, _slash(services, "/open Winter Harbour")).actions[0].path == f"/read/{book}"
    assert _approve(services, _slash(services, "/resume", context)).actions[0].kind == "resume"
    literal_title = _book(client, title="Here")
    assert _approve(services, _slash(services, '/open "Here"', context)).actions[0].path == f"/read/{literal_title}"
    assert "sectionIndex 0" in _slash(services, "/book-outline", context).content
    assert _slash(services, "/cast", context).results[0].status == "completed"
    bookmark = _slash(services, "/bookmark Remember the tide", context)
    assert "Remember the tide" in bookmark.proposals[0].preview
    assert _approve(services, bookmark, approve=False).results[0].status == "declined"
    speaker = _slash(services, "/correct-speaker Rowan", context)
    assert "Speaker: Rowan" in speaker.proposals[0].preview
    assert _approve(services, speaker).results[0].status == "completed"
    assert (
        "Choose a reader sentence"
        in _slash(services, "/correct-speaker Rowan", AssistantContext(screen="reader")).content
    )
    assert "Open a book" in _slash(services, "/cast", AssistantContext(screen="reader")).content


def test_read_results_have_copyable_catalogue_ids(services: Services) -> None:
    response = _slash(services, "/search-voices English")
    assert "voiceId" in response.content
    capabilities = _slash(services, "/commands")
    assert "assign_character_voice · access confirm" in capabilities.content
    empty = _slash(services, "/find-manuscripts no-match")
    assert "No results" in empty.content
    available = next(work for work in services.catalog.list_all() if not work.hidden and not work.download_required)
    proposed = _slash(services, f"/open-included-book {available.work_id}")
    assert _approve(services, proposed, approve=False).results[0].status == "declined"
