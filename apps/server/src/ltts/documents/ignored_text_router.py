# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Read, add, and restore precise speech-only text selections.

Scope: Document API routes for a section's ignored ranges and updates.
Does NOT belong: Range storage, edit remapping, or speech preparation.
"""

from typing import Annotated

from fastapi import APIRouter, Query

from ltts.container import ServicesDep
from ltts.documents.ignored_text import IgnoredTextOut, IgnoredTextUpdate
from ltts.documents.router import DocumentId

router = APIRouter(prefix="/api/documents", tags=["documents"])


@router.get("/{document_id}/ignored-text")
def ignored_text(
    document_id: DocumentId, section_index: Annotated[int, Query(alias="sectionIndex", ge=0)], services: ServicesDep
) -> IgnoredTextOut:
    return services.ignored_text.section(document_id, section_index)


@router.put("/{document_id}/ignored-text")
def update_ignored_text(document_id: DocumentId, body: IgnoredTextUpdate, services: ServicesDep) -> IgnoredTextOut:
    return services.ignored_text.update(document_id, body)
