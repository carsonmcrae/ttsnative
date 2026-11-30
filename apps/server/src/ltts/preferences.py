# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: User preferences shared by every browser that opens this local app.

Scope: A typed preferences document (default voice, playback rate, pace, export format, read-along
behaviour) persisted as one JSON row, with GET/PUT endpoints. Unknown keys are rejected.
Does NOT belong: Per-device UI state such as theme (kept in the browser).
"""

from __future__ import annotations

import json
import re
import threading
from typing import Literal

from fastapi import APIRouter
from pydantic import ConfigDict, Field, field_validator

from ltts.common import ApiModel
from ltts.container import ServicesDep
from ltts.db import Database

_KEY = "user"
_DIALOGUE = "dialogue"
_WORD = r"[a-z]+(?:[-'][a-z]+)*"
_TAG = re.compile(rf"{_WORD}(?: {_WORD}){{0,2}}")


class Preferences(ApiModel):
    model_config = ConfigDict(extra="forbid")

    default_voice_id: str = Field(default="kokoro:af_heart", max_length=120)
    playback_rate: float = Field(default=1.0, ge=0.5, le=3.0)
    pace: float = Field(default=1.0, ge=0.5, le=2.0)
    export_format: Literal["wav", "mp3"] = "mp3"
    auto_scroll: bool = True
    skip_seconds: int = Field(default=15, ge=5, le=60)


class DialogueTags(ApiModel):
    """Extra literal words or short phrases that introduce quoted dialogue."""

    model_config = ConfigDict(extra="forbid")
    tags: list[str] = Field(default_factory=list, max_length=64)

    @field_validator("tags")
    @classmethod
    def normalize(cls, tags: list[str]) -> list[str]:
        words = sorted({" ".join(tag.casefold().split()) for tag in tags})
        if any(len(word) > 40 or not _TAG.fullmatch(word) for word in words):
            raise ValueError("Use one to three English words per dialogue tag, at most 40 characters.")
        return words


class PreferenceStore:
    def __init__(self, db: Database):
        self._db = db
        self._lock = threading.Lock()
        self._dialogue = tuple(DialogueTags.model_validate(self._read(_DIALOGUE)).tags)

    def _read(self, key: str) -> dict[str, object]:
        with self._db.connect() as conn:
            row = conn.execute("SELECT value_json FROM preferences WHERE key = ?", (key,)).fetchone()
        return dict(json.loads(row[0])) if row is not None else {}

    def get(self) -> Preferences:
        stored = self._read(_KEY)
        known = {name: stored[name] for name in Preferences.model_fields if name in stored}
        return Preferences.model_validate(known)

    def _save(self, key: str, value: ApiModel) -> None:
        with self._db.connect() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO preferences (key, value_json) VALUES (?, ?)",
                (key, value.model_dump_json(by_alias=False)),
            )

    def put(self, prefs: Preferences) -> Preferences:
        self._save(_KEY, prefs)
        return prefs

    def dialogue_words(self) -> tuple[str, ...]:
        with self._lock:
            return self._dialogue

    def set_dialogue(self, body: DialogueTags) -> DialogueTags:
        with self._lock:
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


@router.get("/dialogue")
def get_dialogue_tags(services: ServicesDep) -> DialogueTags:
    return DialogueTags(tags=list(services.preferences.dialogue_words()))


@router.put("/dialogue")
def put_dialogue_tags(body: DialogueTags, services: ServicesDep) -> DialogueTags:
    return services.preferences.set_dialogue(body)
