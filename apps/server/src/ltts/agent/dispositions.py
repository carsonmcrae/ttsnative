# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Record why each application API route outside the agent catalog stays out.

Scope: Exact methods and paths, reviewed in the capability parity test.
Does NOT belong: Runtime authorization or web-only interface controls.
"""

EXCLUSIONS = (
    (
        "covered_by_alternate",
        "Use status to verify the identity and readiness of a native instance.",
        ("GET /api/health",),
    ),
    (
        "covered_by_alternate",
        "Use documents_upload with a validated name and an explicit local input file.",
        ("POST /api/documents/upload",),
    ),
    (
        "covered_by_alternate",
        "Use documents_get to read metadata without marking the document as recently opened.",
        ("GET /api/documents/{document_id}",),
    ),
    (
        "app_internal",
        "The app submits a diagnostic reference. This is neither an app-data read nor an authorized agent write.",
        ("POST /api/system/error-references",),
    ),
    (
        "human_only",
        "The owner chooses the web address or external destination and authorizes that connection in the app.",
        (
            "POST /api/documents/url",
            "POST /api/exports/{job_id}/audiobookshelf",
            "GET /api/integrations/audiobookshelf",
            "PUT /api/integrations/audiobookshelf",
            "DELETE /api/integrations/audiobookshelf",
            "POST /api/integrations/audiobookshelf/test",
        ),
    ),
    (
        "human_only",
        "This auditions an unsaved rule in the reader. Automation can save rules and request segment audio.",
        ("POST /api/documents/{document_id}/narration-rules/preview",),
    ),
    (
        "human_only",
        "Exposure, access tokens, activity records and device pairing are administered by the owner in the app.",
        (
            "GET /api/speech-api",
            "PUT /api/speech-api",
            "POST /api/speech-api/token",
            "DELETE /api/speech-api/token",
            "GET /api/speech-api/activity",
            "GET /api/lan",
            "PUT /api/lan",
            "POST /api/lan/pairing",
            "DELETE /api/lan/pairing",
            "GET /api/lan/pairing/qr.svg",
            "DELETE /api/lan/devices/{device_id}",
            "DELETE /api/lan/devices",
            "POST /api/lan/pair",
            "GET /api/lan/device",
        ),
    ),
    (
        "legacy_native_protocol",
        "The reader skill retains its protocol 1 shortcut. Named operations offer the equivalent workflow.",
        (
            "POST /api/agent/v1/exports",
            "GET /api/agent/v1/voices",
            "GET /api/agent/v1/exports/{job_id}",
            "GET /api/agent/v1/exports/{job_id}/download",
            "POST /api/agent/v1/exports/{job_id}/pause",
            "POST /api/agent/v1/exports/{job_id}/resume",
            "POST /api/agent/v1/exports/{job_id}/cancel",
        ),
    ),
    (
        "separate_protocol",
        "Browser-reader ticket acknowledgement uses its own short-lived capabilities. Agents can request and track it.",
        (
            "POST /api/agent-reader/claim",
            "POST /api/agent-reader/ack",
        ),
    ),
    (
        "human_only",
        "Permanently removing a working manuscript and its history requires confirmation in the Writing Desk.",
        ("DELETE /api/manuscripts/{manuscript_id}",),
    ),
    (
        "human_only",
        "Simple TTS Save audio preserves a Library copy and queues an export. "
        "Named document and export operations provide the separate steps.",
        ("POST /api/simple-tts/export",),
    ),
    (
        "human_only",
        "The owner controls the host backup folder and file explorer in the app.",
        (
            "PUT /api/recovery/manuscripts",
            "POST /api/recovery/manuscripts/open",
            "POST /api/recovery/manuscripts/choose-directory",
        ),
    ),
    (
        "human_only",
        "Writing provider setup can change host runtimes, credentials and the destination for unpublished writing.",
        (
            "GET /api/local-assistant/settings",
            "PUT /api/local-assistant/settings",
            "GET /api/local-assistant/models",
            "GET /api/local-assistant/setup",
            "GET /api/local-assistant/setup/custom",
            "PUT /api/local-assistant/setup/custom",
            "DELETE /api/local-assistant/setup/custom",
            "GET /api/local-assistant/setup/model",
            "DELETE /api/local-assistant/setup/model",
            "POST /api/local-assistant/setup/privacy",
            "POST /api/local-assistant/setup/download",
            "POST /api/local-assistant/setup/verify",
        ),
    ),
    (
        "separate_protocol",
        "Writing chats and built-in command approvals use their own interactive session.",
        (
            "POST /api/local-assistant/chat",
            "POST /api/local-assistant/chat/stream",
            "POST /api/local-assistant/tools/decision",
            "GET /api/local-assistant/commands/catalog",
            "POST /api/local-assistant/commands",
            "POST /api/local-assistant/commands/decision",
            "GET /api/local-assistant/conversation",
            "PUT /api/local-assistant/conversation",
        ),
    ),
    (
        "human_only",
        "Optional component maintenance and dictation interact with host devices and application runtime state.",
        (
            "GET /api/setup/components",
            "DELETE /api/setup/components",
            "GET /api/dictation",
            "POST /api/dictation/install",
            "POST /api/dictation/transcribe",
        ),
    ),
    (
        "separate_protocol",
        "Mobile OS sharing and the optional Speech API use separate authentication policies.",
        (
            "POST /share-target",
            "GET /v1/models",
            "GET /v1/voices",
            "GET /v1/audio/voices",
            "POST /v1/audio/speech",
            "DELETE /v1/{path:path}",
            "GET /v1/{path:path}",
            "HEAD /v1/{path:path}",
            "OPTIONS /v1/{path:path}",
            "PATCH /v1/{path:path}",
            "POST /v1/{path:path}",
            "PUT /v1/{path:path}",
        ),
    ),
)
