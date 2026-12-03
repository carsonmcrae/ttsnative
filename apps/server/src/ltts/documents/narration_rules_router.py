# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Read and update a book's narration rules through the document API.

Scope: Get saved rules and replace them with a revision-checked update.
Does NOT belong: Rule matching or preview audio.
"""

from fastapi import APIRouter

from ltts.container import ServicesDep
from ltts.documents.narration_rules import NarrationRulesOut, NarrationRulesUpdate
from ltts.documents.router import DocumentId

router = APIRouter(prefix="/api/documents", tags=["documents"])


@router.get("/{document_id}/narration-rules", response_model_exclude_none=True)
def narration_rules(document_id: DocumentId, services: ServicesDep) -> NarrationRulesOut:
    return services.styling.narration_rules.get(document_id)


@router.put("/{document_id}/narration-rules", response_model_exclude_none=True)
def update_narration_rules(
    document_id: DocumentId, body: NarrationRulesUpdate, services: ServicesDep
) -> NarrationRulesOut:
    return services.styling.narration_rules.update(document_id, body)
