# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Identify a quoted span without changing the surrounding manuscript.

Scope: Validate a selected quote and retain its text alongside its offsets and manual speaker.
Does NOT belong: Finding quotes, predicting speakers, or choosing synthesis voices.
"""

from typing import Annotated

from pydantic import Field, StringConstraints, TypeAdapter, ValidationError, field_validator

from ltts.common import ApiModel
from ltts.documents.cast_aliases import NAME_LIMIT
from ltts.documents.delivery import Part
from ltts.documents.segmenter import MAX_SEGMENT_CHARS

QUOTE_SPEAKERS = "quote_speakers"
_QuoteText = Annotated[str, StringConstraints(min_length=1, max_length=MAX_SEGMENT_CHARS)]
_Speaker = Annotated[str, StringConstraints(max_length=NAME_LIMIT)]
type QuoteChoices = dict[str, tuple[_QuoteText, _Speaker]]
_stored = TypeAdapter(QuoteChoices)


class QuoteTarget(ApiModel):
    start: int = Field(ge=0, lt=MAX_SEGMENT_CHARS)
    end: int = Field(gt=0, le=MAX_SEGMENT_CHARS)
    text: _QuoteText


class CastLineUpdate(ApiModel):
    # null clears a correction, and an empty string chooses the dialogue voice.
    speaker: str | None = Field(max_length=NAME_LIMIT)
    expected_speaker: str | None = Field(default=None, max_length=NAME_LIMIT)
    quote: QuoteTarget | None = None

    @field_validator("speaker", "expected_speaker")
    @classmethod
    def normalize(cls, speaker: str | None) -> str | None:
        return None if speaker is None else " ".join(speaker.split())


def quote_key(start: int, end: int) -> str:
    return f"{start}:{end}"


def is_quote_choices(value: str) -> bool:
    try:
        _stored.validate_json(value)
    except ValidationError:
        return False
    return True


def quote_choices(kinds: dict[str, str]) -> QuoteChoices:
    value = kinds.get(QUOTE_SPEAKERS)
    return _stored.validate_json(value) if value else {}


def quote_choice(choices: QuoteChoices, part: Part) -> str | None:
    entry = choices.get(quote_key(part.start, part.end))
    return entry[1] if entry is not None and entry[0] == part.text else None
