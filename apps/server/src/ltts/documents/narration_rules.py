# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Validate and store per-book rules and match them against imported sentence structure.

Scope: Active formatting and boundary rules, concurrency-safe updates, and precedence over other
automatic rules. Does NOT belong: Engine capabilities or rendering.
"""

from __future__ import annotations

import hashlib
import json
import math
import sqlite3
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal, Self

from pydantic import Field, model_validator

from ltts.common import ApiModel
from ltts.db import Database
from ltts.errors import ConflictError, NotFoundError

Trigger = Literal["bold", "italic", "paragraph", "heading"]
Emphasis = Literal["subtle", "moderate"]
EmphasisSpans = tuple[tuple[int, int, Emphasis], ...]
TRIGGERS: tuple[Trigger, ...] = ("bold", "italic", "paragraph", "heading")
PACE_TRIGGERS = frozenset(("bold", "italic"))
MAX_PAUSE_MS = 10_000


class NarrationRule(ApiModel, extra="forbid"):
    trigger: Trigger
    enabled: bool
    value: float = Field(strict=True, allow_inf_nan=False)
    emphasis: Emphasis | None = None

    @model_validator(mode="after")
    def validate_value(self) -> Self:
        if self.trigger in PACE_TRIGGERS:
            units = self.value * 20
            if not 0.5 <= self.value <= 2 or not math.isclose(units, round(units)):
                raise ValueError("Speaking pace must be from 0.5 to 2 in steps of 0.05.")
        else:
            if self.emphasis is not None:
                raise ValueError("Choose bold or italic text for word emphasis.")
            if not 0 <= self.value <= MAX_PAUSE_MS or not self.value.is_integer():
                raise ValueError("An added pause must be a whole number of milliseconds from 0 to 10000.")
        return self


ActiveRules = Mapping[str, NarrationRule]


class NarrationRulesOut(ApiModel):
    rules: list[NarrationRule]
    revision: str


class NarrationRulesUpdate(ApiModel, extra="forbid"):
    rules: list[NarrationRule] = Field(max_length=len(TRIGGERS))
    expected_revision: str = Field(pattern=r"^[a-f0-9]{64}$")

    @model_validator(mode="after")
    def unique_triggers(self) -> Self:
        if len({rule.trigger for rule in self.rules}) != len(self.rules):
            raise ValueError("Use one rule per trigger.")
        return self


@dataclass(frozen=True, slots=True)
class RuleEffects:
    pace_scale: float = 1.0
    extra_pause_ms: int = 0
    emphasis: EmphasisSpans = ()

    @classmethod
    def preview(cls, rule: NarrationRule, spans: EmphasisSpans = ()) -> RuleEffects:
        if rule.trigger in PACE_TRIGGERS:
            return cls(pace_scale=rule.value, emphasis=spans)
        return cls(extra_pause_ms=int(rule.value))


_EMPTY = "[]"
_SELECT_BOOK = """
SELECT rules_json FROM documents d LEFT JOIN document_narration_rules r ON r.document_id = d.id WHERE d.id = ?
"""


def _revision(encoded: str) -> str:
    return hashlib.sha256(encoded.encode()).hexdigest()


def _result(encoded: str) -> NarrationRulesOut:
    return NarrationRulesOut(rules=json.loads(encoded), revision=_revision(encoded))


def _active_rules(encoded: str) -> ActiveRules:
    return {rule["trigger"]: NarrationRule.model_validate(rule) for rule in json.loads(encoded) if rule["enabled"]}


def _format_effects(active: ActiveRules, spans: list[tuple[int, int, bool, bool]]) -> tuple[float, EmphasisSpans]:
    bold, italic = active.get("bold"), active.get("italic")
    scale = 1.0
    if bold and any(span[2] for span in spans):
        scale = bold.value
    elif italic and any(span[3] for span in spans):
        scale = italic.value
    result: list[tuple[int, int, Emphasis]] = []
    for start, end, is_bold, is_italic in spans:
        strength = (bold.emphasis if bold and is_bold else None) or (italic.emphasis if italic and is_italic else None)
        if strength:
            result.append((start, end, strength))
    return scale, tuple(result)


def _stored_rules(conn: sqlite3.Connection, document_id: str) -> str:
    row = conn.execute(_SELECT_BOOK, (document_id,)).fetchone()
    if row is None:
        raise NotFoundError("That document is no longer in the library.", code="document_not_found")
    return str(row["rules_json"] or _EMPTY)


class NarrationRulesStore:
    def __init__(self, db: Database):
        self._db = db

    def get(self, document_id: str) -> NarrationRulesOut:
        with self._db.connect() as conn:
            return _result(_stored_rules(conn, document_id))

    def active(self, document_id: str) -> ActiveRules:
        with self._db.connect() as conn:
            return _active_rules(_stored_rules(conn, document_id))

    def update(self, document_id: str, body: NarrationRulesUpdate) -> NarrationRulesOut:
        rules = sorted(body.rules, key=lambda rule: TRIGGERS.index(rule.trigger))
        encoded = json.dumps([rule.model_dump(exclude_none=True) for rule in rules], separators=(",", ":"))
        with self._db.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            if body.expected_revision != _revision(_stored_rules(conn, document_id)):
                raise ConflictError(
                    "Narration rules changed on another device or tab. Review the latest rules and try again.",
                    code="narration_rules_changed",
                )
            if rules:
                conn.execute(
                    """INSERT INTO document_narration_rules (document_id, rules_json) VALUES (?, ?)
                       ON CONFLICT(document_id) DO UPDATE SET rules_json = excluded.rules_json""",
                    (document_id, encoded),
                )
            else:
                conn.execute("DELETE FROM document_narration_rules WHERE document_id = ?", (document_id,))
        return _result(encoded)

    @staticmethod
    def for_segment(
        conn: sqlite3.Connection,
        document_id: str,
        index: int,
        *,
        explicit_style: bool,
        explicit_pause: bool,
        snapshot: ActiveRules | None = None,
    ) -> RuleEffects:
        if snapshot is not None and not snapshot:
            return RuleEffects()
        row = conn.execute(
            """SELECT r.rules_json, s.kind, s.boundary, s.emphasis_json
               FROM segments s LEFT JOIN document_narration_rules r ON r.document_id = s.document_id
               WHERE s.document_id = ? AND s.idx = ?""",
            (document_id, index),
        ).fetchone()
        if row is None:
            return RuleEffects()
        active = snapshot if snapshot is not None else _active_rules(row["rules_json"] or _EMPTY)
        scale = 1.0
        emphasis: EmphasisSpans = ()
        if not explicit_style and PACE_TRIGGERS.intersection(active):
            scale, emphasis = _format_effects(active, json.loads(row["emphasis_json"]))
        boundary_rule = active.get(row["kind"]) if row["boundary"] in ("paragraph", "section") else None
        pause = int(boundary_rule.value) if boundary_rule is not None and not explicit_pause else 0
        return RuleEffects(scale, pause, emphasis)
