# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: User preferences shared by every browser that opens this local app.

Scope: A typed preferences document (default voice, playback rate, pace, export format, read-along
behaviour) and literal dialogue tags, including atomic changes to individual tags. Unknown keys are
rejected.
Does NOT belong: Per-device UI state such as theme (kept in the browser).
"""

from __future__ import annotations

import json
import re
import sqlite3
import threading
from typing import Annotated, Literal

from fastapi import APIRouter, Body
from pydantic import AfterValidator, ConfigDict, Field, field_validator

from ltts.common import ApiModel
from ltts.container import ServicesDep
from ltts.db import BEGIN_IMMEDIATE, Database
from ltts.errors import ConflictError, ForbiddenError
from ltts.local_model import LocalProviderName

_KEY = "user"
_DELETE_PREFERENCE = "DELETE FROM preferences WHERE key=?"
_DIALOGUE = "dialogue"
_LOCAL_ASSISTANT = "local-assistant"
_CUSTOM_ASSISTANT_SELECTION = "local-assistant-custom-selection"
_LOCAL_ASSISTANT_VERIFICATION = "local-assistant-verification"
_LOCAL_ASSISTANT_CHAT = "local-assistant-chat"
_WORD = r"[a-z]+(?:[-'][a-z]+)*"
_TAG = re.compile(rf"{_WORD}(?: {_WORD}){{0,2}}")
_TAG_LIMIT = 64


def _normalize_tag(tag: str) -> str:
    words = " ".join(tag.casefold().split())
    if len(words) > 40 or not _TAG.fullmatch(words):
        raise ValueError("Use one to three English words per dialogue tag, at most 40 characters.")
    return words


DialogueTag = Annotated[str, AfterValidator(_normalize_tag)]


class Preferences(ApiModel):
    model_config = ConfigDict(extra="forbid")

    default_voice_id: str = Field(default="kokoro:af_heart", max_length=120)
    playback_rate: float = Field(default=1.0, ge=0.5, le=3.0)
    pace: float = Field(default=1.0, ge=0.5, le=2.0)
    export_format: Literal["wav", "mp3"] = "mp3"
    auto_scroll: bool = True
    skip_seconds: int = Field(default=15, ge=5, le=60)


class LocalAssistantConfig(ApiModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool = False
    show_launcher: bool = True
    remember_chat: bool = False
    allow_app_actions: bool = False
    selected_model: str | None = Field(default=None, max_length=160)
    selected_provider: LocalProviderName = "ollama"


class AssistantCustomSelection(ApiModel):
    model: str
    revision: str


class AssistantVerification(ApiModel):
    provider: str
    model: str
    digest: str | None = None
    tools_verified: bool


class AssistantVerifications(ApiModel):
    entries: list[AssistantVerification] = Field(default_factory=list)


class SavedAssistantTurn(ApiModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8_128)


class SavedAssistantChat(ApiModel):
    id: str | None = Field(default=None, pattern=r"^[0-9a-f]{32}$")
    turns: list[SavedAssistantTurn] = Field(default_factory=list, max_length=16)


class ResetPreferences(ApiModel):
    model_config = ConfigDict(extra="forbid")
    scope: Literal["playback", "reading", "voice"]


_RESET_FIELDS = {
    "playback": ("playback_rate", "pace", "export_format", "skip_seconds"),
    "reading": ("auto_scroll",),
    "voice": ("default_voice_id",),
}


class DialogueTags(ApiModel):
    """Extra literal words or short phrases that introduce quoted dialogue."""

    model_config = ConfigDict(extra="forbid")
    tags: list[DialogueTag] = Field(default_factory=list, max_length=_TAG_LIMIT)

    @field_validator("tags")
    @classmethod
    def unique(cls, tags: list[str]) -> list[str]:
        return sorted(set(tags))


class _DialogueTagInput(ApiModel):
    model_config = ConfigDict(extra="forbid")
    tags: list[DialogueTag] = Field(min_length=1, max_length=_TAG_LIMIT)


class AddDialogueTags(_DialogueTagInput):
    action: Literal["add"]


class ReplaceDialogueTag(_DialogueTagInput):
    action: Literal["replace"]
    tag: DialogueTag


class RemoveDialogueTag(ApiModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["remove"]
    tag: DialogueTag


DialogueTagEdit = AddDialogueTags | ReplaceDialogueTag | RemoveDialogueTag


class PreferenceStore:
    def __init__(self, db: Database):
        self._db = db
        self._lock = threading.Lock()
        self._dialogue = tuple(DialogueTags.model_validate(self._read(_DIALOGUE)).tags)

    @staticmethod
    def _read_value(conn: sqlite3.Connection, key: str) -> dict[str, object]:
        row = conn.execute("SELECT value_json FROM preferences WHERE key = ?", (key,)).fetchone()
        return dict(json.loads(row[0])) if row is not None else {}

    @staticmethod
    def _save_value(conn: sqlite3.Connection, key: str, value: ApiModel) -> None:
        conn.execute(
            "INSERT OR REPLACE INTO preferences (key, value_json) VALUES (?, ?)",
            (key, value.model_dump_json(by_alias=False)),
        )

    def _read(self, key: str) -> dict[str, object]:
        with self._db.connect() as conn:
            return self._read_value(conn, key)

    def get(self) -> Preferences:
        return self._decode(self._read(_KEY))

    @staticmethod
    def _decode(stored: dict[str, object]) -> Preferences:
        known = {name: stored[name] for name in Preferences.model_fields if name in stored}
        return Preferences.model_validate(known)

    def reset(self, body: ResetPreferences) -> Preferences:
        with self._db.connect() as conn:
            # Read and update one snapshot even if another device is saving preferences.
            conn.execute(BEGIN_IMMEDIATE)
            current = self._decode(self._read_value(conn, _KEY))
            defaults = Preferences().model_dump(by_alias=False)
            updated = current.model_copy(update={key: defaults[key] for key in _RESET_FIELDS[body.scope]})
            self._save_value(conn, _KEY, updated)
        return updated

    def _save(self, key: str, value: ApiModel) -> None:
        with self._db.connect() as conn:
            self._save_value(conn, key, value)

    def put(self, prefs: Preferences) -> Preferences:
        self._save(_KEY, prefs)
        return prefs

    def local_assistant(self) -> LocalAssistantConfig:
        return self.local_assistant_snapshot()[0]

    @classmethod
    def _custom_selection(cls, conn: sqlite3.Connection) -> AssistantCustomSelection | None:
        stored = cls._read_value(conn, _CUSTOM_ASSISTANT_SELECTION)
        return AssistantCustomSelection.model_validate(stored) if stored else None

    def local_assistant_snapshot(self) -> tuple[LocalAssistantConfig, AssistantCustomSelection | None]:
        with self._db.connect() as conn:
            conn.execute("BEGIN")
            config = LocalAssistantConfig.model_validate(self._read_value(conn, _LOCAL_ASSISTANT))
            custom = self._custom_selection(conn)
        if custom is not None:
            config = config.model_copy(update={"selected_provider": "custom", "selected_model": custom.model})
        return config, custom

    def _store_assistant_config(
        self, conn: sqlite3.Connection, config: LocalAssistantConfig, custom_revision: str | None
    ) -> None:
        if config.selected_provider != "custom":
            conn.execute(_DELETE_PREFERENCE, (_CUSTOM_ASSISTANT_SELECTION,))
            self._save_value(conn, _LOCAL_ASSISTANT, config)
            return
        if custom_revision is not None and config.selected_model is not None:
            custom = AssistantCustomSelection(model=config.selected_model, revision=custom_revision)
            self._save_value(conn, _CUSTOM_ASSISTANT_SELECTION, custom)
        else:
            active = self._custom_selection(conn)
            if active is None or active.model != config.selected_model:
                raise ForbiddenError("Choose the verified model to activate it.", code="assistant_custom_activate")
        # Older installations still read the same preference and keep their last native selection.
        native = LocalAssistantConfig.model_validate(self._read_value(conn, _LOCAL_ASSISTANT))
        fallback = config.model_copy(
            update={"selected_provider": native.selected_provider, "selected_model": native.selected_model}
        )
        self._save_value(conn, _LOCAL_ASSISTANT, fallback)

    def set_local_assistant(self, config: LocalAssistantConfig, *, custom_revision: str | None = None) -> None:
        with self._db.connect() as conn:
            conn.execute(BEGIN_IMMEDIATE)
            self._store_assistant_config(conn, config, custom_revision)
            if not config.remember_chat:
                conn.execute(_DELETE_PREFERENCE, (_LOCAL_ASSISTANT_CHAT,))

    def assistant_verifications(self) -> AssistantVerifications:
        return AssistantVerifications.model_validate(self._read(_LOCAL_ASSISTANT_VERIFICATION))

    def save_assistant_verification(self, entry: AssistantVerification) -> None:
        self._update_model_verifications(entry.provider, entry.model, entry)

    def forget_assistant_verification(self, provider: str, model: str) -> None:
        self._update_model_verifications(provider, model, None)

    def _update_model_verifications(self, provider: str, model: str, entry: AssistantVerification | None) -> None:
        with self._db.connect() as conn:
            conn.execute(BEGIN_IMMEDIATE)
            entries = AssistantVerifications.model_validate(
                self._read_value(conn, _LOCAL_ASSISTANT_VERIFICATION)
            ).entries
            entries = [item for item in entries if (item.provider, item.model) != (provider, model)]
            if entry is not None:
                entries.append(entry)
            self._save_value(conn, _LOCAL_ASSISTANT_VERIFICATION, AssistantVerifications(entries=entries[-16:]))

    def assistant_chat(self) -> SavedAssistantChat:
        return SavedAssistantChat.model_validate(self._read(_LOCAL_ASSISTANT_CHAT))

    def save_assistant_chat(self, chat: SavedAssistantChat) -> SavedAssistantChat:
        with self._db.connect() as conn:
            conn.execute(BEGIN_IMMEDIATE)
            config = LocalAssistantConfig.model_validate(self._read_value(conn, _LOCAL_ASSISTANT))
            if config.remember_chat and chat.turns:
                self._save_value(conn, _LOCAL_ASSISTANT_CHAT, chat)
                return chat
            conn.execute(_DELETE_PREFERENCE, (_LOCAL_ASSISTANT_CHAT,))
            return SavedAssistantChat()

    def dialogue_words(self) -> tuple[str, ...]:
        with self._lock:
            return self._dialogue

    def set_dialogue(self, body: DialogueTags) -> DialogueTags:
        with self._lock:
            return self._write_dialogue(body)

    def edit_dialogue(self, edit: DialogueTagEdit) -> DialogueTags:
        """Merge a change into the latest list, while holding the same lock as the PUT."""
        with self._lock:
            tags = set(self._dialogue)
            if edit.action != "add":
                if edit.tag not in tags:
                    raise ConflictError("This dialogue tag was changed or removed.", code="dialogue_tag_missing")
                tags.remove(edit.tag)
            if edit.action != "remove":
                tags.update(edit.tags)
            if len(tags) > _TAG_LIMIT:
                raise ConflictError(
                    f"Save at most {_TAG_LIMIT} dialogue tags. Remove a tag first.", code="dialogue_tag_limit"
                )
            return self._write_dialogue(DialogueTags(tags=list(tags)))

    def _write_dialogue(self, body: DialogueTags) -> DialogueTags:
        self._save(_DIALOGUE, body)
        self._dialogue = tuple(body.tags)
        return body


router = APIRouter(prefix="/api/preferences", tags=["preferences"])


@router.get("")
def get_preferences(services: ServicesDep) -> Preferences:
    return services.preferences.get()


@router.put("")
def put_preferences(body: Preferences, services: ServicesDep) -> Preferences:
    return services.preferences.put(body)


@router.post("/reset")
def reset_preferences(body: ResetPreferences, services: ServicesDep) -> Preferences:
    return services.preferences.reset(body)


@router.get("/dialogue")
def get_dialogue_tags(services: ServicesDep) -> DialogueTags:
    return DialogueTags(tags=list(services.preferences.dialogue_words()))


@router.put("/dialogue")
def put_dialogue_tags(body: DialogueTags, services: ServicesDep) -> DialogueTags:
    return services.preferences.set_dialogue(body)


@router.patch("/dialogue")
def patch_dialogue_tags(
    body: Annotated[DialogueTagEdit, Body(discriminator="action")], services: ServicesDep
) -> DialogueTags:
    return services.preferences.edit_dialogue(body)
