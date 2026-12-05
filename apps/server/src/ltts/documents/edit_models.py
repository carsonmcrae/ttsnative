# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Describe paragraph revisions and private comment anchors on the document API.

Scope: Version preconditions, immutable change IDs, bounds for private notes and selected quotations.
Does NOT belong: Editing SQL or narration.
"""

from typing import Annotated, Literal

from pydantic import Field

from ltts.common import ApiModel
from ltts.documents.structures import Indentation

Index = Annotated[int, Field(ge=0)]


class EditRequest(ApiModel):
    expected_version: Index
    section_index: Index
    paragraph_index: Index
    text: str = Field(max_length=2_000_000)
    expected_text: str | None = Field(default=None, max_length=2_000_000)
    indentation: Indentation | None = None  # omit to keep the existing override, null to use the book default


class RestoreRequest(ApiModel):
    expected_version: Index
    edit_id: int | None = Field(default=None, gt=0)
    section_index: Index | None = None


class EditOut(ApiModel):
    version: int
    section_index: int
    paragraph_index: int
    before: str
    after: str
    created_at: str
    active: bool
    action: Literal["edit", "undo", "redo", "restore"]
    indentation_changed: bool = False


class EditorState(ApiModel):
    version: int
    has_source: bool
    history: list[EditOut]


class CommentText(ApiModel):
    body: str = Field(min_length=1, max_length=8000)
    searchable: bool = False


class CommentIn(CommentText):
    section_index: Index
    paragraph_index: Index | None = None
    quote_offset: Index | None = None
    quote: str = Field(default="", max_length=16000)


class CommentOut(CommentIn):
    id: str
    created_at: str
    updated_at: str | None
    segment_index: int | None
    detached: bool
