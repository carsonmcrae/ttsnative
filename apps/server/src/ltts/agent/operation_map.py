# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Explicit allowlist for the authenticated local automation API.

Scope: Stable operation names, existing API routes and which calls need owner authorization.
Does NOT belong: Feature validation, native bearer authentication or arbitrary HTTP routing.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

DOCUMENT_COVER_PATH = "/api/documents/{document_id}/cover"
DIALOGUE_PREFERENCES_PATH = "/api/preferences/dialogue"
NARRATION_RULES_PATH = "/api/documents/{document_id}/narration-rules"
IGNORED_TEXT_PATH = "/api/documents/{document_id}/ignored-text"
ACCELERATOR_PATH = "/api/engines/kokoro/accelerator"
PORTABLE_BACKUP_PATH = "/api/recovery/archives"
PORTABLE_BACKUP_ITEM = PORTABLE_BACKUP_PATH + "/{archive_id}"
MANUSCRIPT_BACKUP_PATH = "/api/recovery/manuscripts"
MANUSCRIPT_SNAPSHOTS_PATH = MANUSCRIPT_BACKUP_PATH + "/snapshots"
MANUSCRIPT_SNAPSHOT = MANUSCRIPT_SNAPSHOTS_PATH + "/{snapshot_id}"


@dataclass(frozen=True)
class Operation:
    name: str
    method: str
    source: str
    access: Literal["read", "change", "confirm"] = "change"
    transfer: Literal["json", "upload", "download", "upload_download", "text"] = "json"
    network: bool = False


# Keep destructive, external and consent-bearing operations out of unattended clients by default.
# Browser/device identity, credentials and executable installations stay with the person in the UI.
OPERATIONS = (
    Operation("status", "GET", "/api/agent/v1/status", "read"),
    Operation("navigation_open", "POST", "/api/agent/v1/navigation"),
    Operation("documents_list", "GET", "/api/documents", "read"),
    Operation("documents_get", "GET", "/api/agent/v1/document-details/{document_id}", "read"),
    Operation("documents_section", "GET", "/api/documents/{document_id}/sections/{section_index}", "read"),
    Operation("documents_search", "GET", "/api/documents/{document_id}/search", "read"),
    Operation("documents_upload", "POST", "/api/agent/v1/documents/upload", "change", "upload"),
    Operation("documents_paste", "POST", "/api/documents/text"),
    Operation("simple_tts_extract", "POST", "/api/simple-tts/open", "read", "upload"),
    Operation("documents_ocr_preview", "POST", "/api/documents/ocr-preview", "change", "upload"),
    Operation("documents_ocr_commit", "POST", "/api/documents/ocr-preview/commit"),
    Operation("documents_markdown_preview", "POST", "/api/documents/markdown-preview", "change", "upload"),
    Operation("documents_markdown_refresh", "POST", "/api/documents/markdown-preview/refresh", "read"),
    Operation("documents_markdown_commit", "POST", "/api/documents/markdown-preview/commit", "confirm"),
    Operation("documents_markdown_open_source", "POST", "/api/documents/{document_id}/markdown-preview", "change"),
    Operation("documents_edit_section", "PATCH", "/api/documents/{document_id}/sections/{section_index}"),
    Operation("documents_editor", "GET", "/api/documents/{document_id}/editor", "read"),
    Operation("documents_edit_paragraph", "POST", "/api/documents/{document_id}/edits"),
    Operation("documents_restore_edit", "POST", "/api/documents/{document_id}/edits/restore", "confirm"),
    Operation("documents_export_text", "GET", "/api/documents/{document_id}/document-export", "confirm", "download"),
    Operation("comments_list", "GET", "/api/documents/{document_id}/comments", "read"),
    Operation("comments_create", "POST", "/api/documents/{document_id}/comments"),
    Operation("comments_update", "PATCH", "/api/documents/{document_id}/comments/{comment_id}"),
    Operation("comments_delete", "DELETE", "/api/documents/{document_id}/comments/{comment_id}", "confirm"),
    Operation("documents_delete", "DELETE", "/api/documents/{document_id}", "confirm"),
    Operation("documents_progress", "PUT", "/api/documents/{document_id}/progress"),
    Operation("manuscripts_list", "GET", "/api/manuscripts", "read"),
    Operation("manuscripts_get", "GET", "/api/manuscripts/{manuscript_id}", "read"),
    Operation("manuscripts_create", "POST", "/api/manuscripts"),
    Operation("manuscripts_update", "PUT", "/api/manuscripts/{manuscript_id}", "confirm"),
    Operation("manuscripts_open_reading_copy", "POST", "/api/manuscripts/{manuscript_id}/read", "confirm"),
    Operation("manuscripts_export", "GET", "/api/manuscripts/{manuscript_id}/export", "confirm", "download"),
    Operation("manuscripts_revisions", "GET", "/api/manuscripts/{manuscript_id}/revisions", "read"),
    Operation("manuscripts_revision", "GET", "/api/manuscripts/{manuscript_id}/revisions/{revision}", "read"),
    Operation(
        "manuscripts_restore", "POST", "/api/manuscripts/{manuscript_id}/revisions/{revision}/restore", "confirm"
    ),
    Operation("documents_details", "GET", "/api/documents/{document_id}/details", "read"),
    Operation("documents_update_details", "PUT", "/api/documents/{document_id}/details"),
    Operation("documents_cover", "GET", DOCUMENT_COVER_PATH, "read", "download"),
    Operation("documents_set_cover", "PUT", DOCUMENT_COVER_PATH, "change", "upload"),
    Operation("documents_remove_cover", "DELETE", DOCUMENT_COVER_PATH, "confirm"),
    Operation("documents_cleanup", "GET", "/api/documents/{document_id}/cleanup", "read"),
    Operation("documents_apply_cleanup", "POST", "/api/documents/{document_id}/cleanup/apply"),
    Operation("documents_undo_cleanup", "POST", "/api/documents/{document_id}/cleanup/undo"),
    Operation("documents_page_cleanup", "GET", "/api/documents/{document_id}/page-cleanup", "read"),
    Operation("documents_update_page_cleanup", "PUT", "/api/documents/{document_id}/page-cleanup"),
    Operation("bookmarks_list", "GET", "/api/documents/{document_id}/bookmarks", "read"),
    Operation("bookmarks_create", "POST", "/api/documents/{document_id}/bookmarks"),
    Operation("bookmarks_update", "PATCH", "/api/documents/{document_id}/bookmarks/{bookmark_id}"),
    Operation("bookmarks_delete", "DELETE", "/api/documents/{document_id}/bookmarks/{bookmark_id}", "confirm"),
    Operation("library_folders", "GET", "/api/library/folders", "read"),
    Operation("library_create_folder", "POST", "/api/library/folders"),
    Operation("library_update_folder", "PATCH", "/api/library/folders/{folder_id}"),
    Operation("library_delete_folder", "DELETE", "/api/library/folders/{folder_id}", "confirm"),
    Operation("library_collections", "GET", "/api/library/collections", "read"),
    Operation("library_create_collection", "POST", "/api/library/collections"),
    Operation("library_update_collection", "PATCH", "/api/library/collections/{collection_id}"),
    Operation("library_delete_collection", "DELETE", "/api/library/collections/{collection_id}", "confirm"),
    Operation("library_collection_membership", "POST", "/api/library/collections/{collection_id}/documents"),
    Operation("library_tags", "GET", "/api/library/tags", "read"),
    Operation("discovery_search", "GET", "/api/discovery/search", "read"),
    Operation("library_update_shelf", "PUT", "/api/documents/{document_id}/shelf"),
    Operation("library_organize", "POST", "/api/library/organize"),
    Operation("library_included_books", "GET", "/api/library/works", "read"),
    Operation("library_book_status", "GET", "/api/library/works/settings", "read"),
    Operation("library_configure_books", "PUT", "/api/library/works/settings", "confirm"),
    Operation("library_remove_downloads", "DELETE", "/api/library/works/downloads", "confirm"),
    Operation("library_open_book", "POST", "/api/library/works/{work_id}/open", "confirm", network=True),
    Operation("library_book_cover", "GET", "/api/library/works/{work_id}/cover", "read", "download"),
    Operation("library_credits", "GET", "/api/library/works/credits", "read", "text"),
    Operation("library_hide_book", "PUT", "/api/library/works/{work_id}/hidden"),
    Operation("styles_get", "GET", "/api/documents/{document_id}/styles", "read"),
    Operation("styles_update", "PUT", "/api/documents/{document_id}/styles"),
    Operation("narration_rules_get", "GET", NARRATION_RULES_PATH, "read"),
    Operation("narration_rules_update", "PUT", NARRATION_RULES_PATH),
    Operation("ignored_text_get", "GET", IGNORED_TEXT_PATH, "read"),
    Operation("ignored_text_update", "PUT", IGNORED_TEXT_PATH),
    Operation("cast_update", "PUT", "/api/documents/{document_id}/cast"),
    Operation("cast_characters", "GET", "/api/documents/{document_id}/characters", "read"),
    Operation(
        "cast_section_characters", "GET", "/api/documents/{document_id}/sections/{section_index}/characters", "read"
    ),
    Operation("cast_update_characters", "PUT", "/api/documents/{document_id}/characters"),
    Operation("cast_update_aliases", "PUT", "/api/documents/{document_id}/characters/aliases"),
    Operation("cast_review", "GET", "/api/documents/{document_id}/cast/review", "read"),
    Operation("cast_review_segment", "PUT", "/api/documents/{document_id}/cast/review/{index}"),
    Operation("cast_presets", "GET", "/api/cast-presets", "read"),
    Operation("cast_save_preset", "POST", "/api/documents/{document_id}/cast-presets"),
    Operation("cast_apply_preset", "POST", "/api/documents/{document_id}/cast-presets/{preset_id}/apply"),
    Operation("cast_delete_preset", "DELETE", "/api/cast-presets/{preset_id}", "confirm"),
    Operation("reader_preset", "GET", "/api/documents/{document_id}/preset", "read"),
    Operation("reader_apply_preset", "POST", "/api/documents/{document_id}/preset/apply"),
    Operation("reader_remove_preset", "DELETE", "/api/documents/{document_id}/preset", "confirm"),
    Operation("reader_handoff", "POST", "/api/agent/v1/read-requests"),
    Operation("reader_progress", "GET", "/api/agent/v1/read-requests/{request_id}", "read"),
    Operation("reader_segment_audio", "GET", "/api/documents/{document_id}/segments/{index}/audio", "read", "download"),
    Operation("reader_regenerate_take", "POST", "/api/documents/{document_id}/segments/{index}/takes"),
    Operation("reader_cached_audio", "GET", "/api/audio/{key}", "read", "download"),
    Operation("voices_list", "GET", "/api/voices", "read"),
    Operation("voices_preview", "POST", "/api/voices/{voice_id}/preview", "read", "download"),
    Operation("voices_blends", "GET", "/api/voice-profiles/blends", "read"),
    Operation("voices_create_blend", "POST", "/api/voice-profiles/blends"),
    Operation("voices_delete_blend", "DELETE", "/api/voice-profiles/blends/{blend_id}", "confirm"),
    Operation("voices_profiles", "GET", "/api/voice-profiles", "read"),
    Operation("voices_consent_statement", "GET", "/api/voice-profiles/consent", "read"),
    Operation("voices_analyse_recording", "POST", "/api/voice-profiles/analyze", "confirm", "upload"),
    Operation("voices_cleanup_preview", "POST", "/api/voice-profiles/cleanup-preview", "confirm", "upload_download"),
    Operation("voices_create_profile", "POST", "/api/voice-profiles", "confirm", "upload"),
    Operation("voices_preview_import", "POST", "/api/voice-profiles/import/preview", "confirm", "upload"),
    Operation("voices_import_profile", "POST", "/api/voice-profiles/import", "confirm", "upload"),
    Operation("voices_export_profile", "GET", "/api/voice-profiles/{profile_id}/export", "confirm", "download"),
    Operation("voices_reference_audio", "GET", "/api/voice-profiles/{profile_id}/reference", "confirm", "download"),
    Operation("voices_update_profile", "PATCH", "/api/voice-profiles/{profile_id}"),
    Operation("voices_build_styles", "POST", "/api/voice-profiles/{profile_id}/styles", "confirm"),
    Operation("voices_restore_styles", "POST", "/api/voice-profiles/{profile_id}/styles/restore"),
    Operation("voices_tune", "POST", "/api/voice-profiles/{profile_id}/tuning", "confirm"),
    Operation(
        "voices_tuning_sample",
        "GET",
        "/api/voice-profiles/{profile_id}/tuning/samples/{arm}/{index}",
        "confirm",
        "download",
    ),
    Operation("voices_keep_tuning", "POST", "/api/voice-profiles/{profile_id}/tuning/keep", "confirm"),
    Operation("voices_discard_tuning", "DELETE", "/api/voice-profiles/{profile_id}/tuning", "confirm"),
    Operation("voices_delete_adapter", "DELETE", "/api/voice-profiles/{profile_id}/adapter", "confirm"),
    Operation("voices_match", "POST", "/api/voice-profiles/{profile_id}/matched-voice", "confirm"),
    Operation("voices_delete_profile", "DELETE", "/api/voice-profiles/{profile_id}", "confirm"),
    Operation("voice_designer_generate", "POST", "/api/voice-designer/generations", "confirm"),
    Operation("voice_designer_status", "GET", "/api/voice-designer/generations/{job_id}", "read"),
    Operation(
        "voice_designer_preview",
        "GET",
        "/api/voice-designer/generations/{job_id}/candidates/{candidate_id}",
        "confirm",
        "download",
    ),
    Operation("voice_designer_save", "POST", "/api/voice-designer/generations/{job_id}/save", "confirm"),
    Operation("studio_sessions", "GET", "/api/voice-sessions", "read"),
    Operation("studio_get_session", "GET", "/api/voice-sessions/{session_id}", "read"),
    Operation("studio_create_session", "POST", "/api/voice-sessions"),
    Operation("studio_check_microphone_recording", "POST", "/api/voice-sessions/microphone-check", "change", "upload"),
    Operation("studio_save_take", "PUT", "/api/voice-sessions/{session_id}/takes/{number}", "confirm", "upload"),
    Operation(
        "studio_play_take", "GET", "/api/voice-sessions/{session_id}/takes/{number}/audio", "confirm", "download"
    ),
    Operation(
        "studio_play_previous_take",
        "GET",
        "/api/voice-sessions/{session_id}/takes/{number}/previous/audio",
        "confirm",
        "download",
    ),
    Operation("studio_restore_take", "POST", "/api/voice-sessions/{session_id}/takes/{number}/restore"),
    Operation("studio_delete_take", "DELETE", "/api/voice-sessions/{session_id}/takes/{number}", "confirm"),
    Operation("studio_delete_session", "DELETE", "/api/voice-sessions/{session_id}", "confirm"),
    Operation("studio_build", "POST", "/api/voice-sessions/{session_id}/build", "confirm"),
    Operation("studio_import_recording", "POST", "/api/voice-sessions/{session_id}/import", "confirm", "upload"),
    Operation("studio_finish_profile", "POST", "/api/voice-sessions/{session_id}/finish", "confirm"),
    Operation(
        "studio_candidate_sample",
        "GET",
        "/api/voice-sessions/{session_id}/candidates/{index}/samples/{sample}",
        "confirm",
        "download",
    ),
    Operation("pronunciations_list", "GET", "/api/pronunciations", "read"),
    Operation("pronunciations_create", "POST", "/api/pronunciations"),
    Operation("pronunciations_update", "PUT", "/api/pronunciations/{rule_id}"),
    Operation("pronunciations_delete", "DELETE", "/api/pronunciations/{rule_id}", "confirm"),
    Operation("pronunciation_dictionary_export", "GET", "/api/pronunciation-dictionary", "read"),
    Operation("pronunciation_dictionary_import", "POST", "/api/pronunciation-dictionary/import", "confirm"),
    Operation("pronunciation_dictionary_clear", "POST", "/api/pronunciation-dictionary/clear", "confirm"),
    Operation("pronunciations_sounds", "POST", "/api/pronunciations/sounds", "read"),
    Operation("pronunciations_preview", "POST", "/api/pronunciation-preview", "read"),
    Operation("effects_library", "GET", "/api/sound-effects/library", "read"),
    Operation("effects_list", "GET", "/api/documents/{document_id}/sound-effects", "read"),
    Operation("effects_create", "POST", "/api/documents/{document_id}/sound-effects"),
    Operation("effects_update", "PATCH", "/api/documents/{document_id}/sound-effects/{effect_id}"),
    Operation("effects_delete", "DELETE", "/api/documents/{document_id}/sound-effects/{effect_id}", "confirm"),
    Operation("effects_review", "POST", "/api/documents/{document_id}/sound-effects/review"),
    Operation("effects_analyse", "POST", "/api/documents/{document_id}/sound-effects/analyse"),
    Operation("preferences_get", "GET", "/api/preferences", "read"),
    Operation("preferences_update", "PUT", "/api/preferences"),
    Operation("preferences_reset", "POST", "/api/preferences/reset", "confirm"),
    Operation("preferences_dialogue", "GET", DIALOGUE_PREFERENCES_PATH, "read"),
    Operation("preferences_update_dialogue", "PUT", DIALOGUE_PREFERENCES_PATH, "confirm"),
    Operation("preferences_patch_dialogue", "PATCH", DIALOGUE_PREFERENCES_PATH, "confirm"),
    Operation("engines_list", "GET", "/api/engines", "read"),
    Operation("chatterbox_startup", "GET", "/api/engines/chatterbox/startup", "read"),
    Operation("chatterbox_set_idle", "PUT", "/api/engines/chatterbox/startup", "confirm"),
    Operation("engines_set_performance", "PUT", "/api/engines/{engine_id}/performance", "confirm"),
    Operation("engines_install", "POST", "/api/engines/{engine_id}/install", "confirm", network=True),
    Operation("engines_update", "POST", "/api/engines/{engine_id}/update", "confirm", network=True),
    Operation("engines_repair", "POST", "/api/engines/{engine_id}/repair", "confirm", network=True),
    Operation("engines_uninstall", "DELETE", "/api/engines/{engine_id}", "confirm"),
    Operation("engines_install_accelerator", "POST", ACCELERATOR_PATH, "confirm", network=True),
    Operation("engines_uninstall_accelerator", "DELETE", ACCELERATOR_PATH, "confirm"),
    Operation("jobs_list", "GET", "/api/jobs", "read"),
    Operation("jobs_get", "GET", "/api/jobs/{job_id}", "read"),
    Operation("jobs_cancel", "POST", "/api/jobs/{job_id}/cancel", "confirm"),
    Operation("exports_list", "GET", "/api/exports", "read"),
    Operation("exports_history", "GET", "/api/exports/history", "read"),
    Operation("exports_document_history", "GET", "/api/exports/document-history", "read"),
    # Live elapsed and estimated times are read-only queue metadata, without document text or files.
    Operation("exports_queue", "GET", "/api/exports/queue", "read"),
    Operation("exports_get", "GET", "/api/exports/{job_id}", "read"),
    Operation("exports_create", "POST", "/api/exports"),
    Operation("exports_pause", "POST", "/api/exports/{job_id}/pause"),
    Operation("exports_resume", "POST", "/api/exports/{job_id}/resume"),
    Operation("exports_cancel", "POST", "/api/exports/{job_id}/cancel", "confirm"),
    Operation("exports_delete", "DELETE", "/api/exports/{job_id}", "confirm"),
    Operation("exports_download", "GET", "/api/exports/{job_id}/download", "read", "download"),
    Operation("media_list", "GET", "/api/media", "read"),
    Operation("media_import", "POST", "/api/media", "change", "upload"),
    Operation("media_replace_audio", "PUT", "/api/media/{media_id}/audio", "confirm", "upload"),
    Operation("media_preview", "GET", "/api/media/{media_id}/audio", "read", "download"),
    Operation("media_update", "PATCH", "/api/media/{media_id}"),
    Operation("media_delete", "DELETE", "/api/media/{media_id}", "confirm"),
    Operation("media_document_list", "GET", "/api/documents/{document_id}/media", "read"),
    Operation("media_document_assign", "PUT", "/api/documents/{document_id}/media"),
    Operation("media_document_audio", "GET", "/api/documents/{document_id}/media/{media_id}/audio", "read", "download"),
    Operation("system_info", "GET", "/api/system", "read"),
    Operation("storage_overview", "GET", "/api/system/storage", "read"),
    Operation("storage_items", "GET", "/api/system/storage/{category}/items", "read"),
    Operation("storage_audio_imports", "GET", "/api/system/storage/audio-imports", "read"),
    Operation("storage_set_cache_limit", "PUT", "/api/system/storage/cache-limit", "confirm"),
    Operation("storage_cleanup_item", "POST", "/api/system/storage/cleanup", "confirm"),
    Operation("system_clear_cache", "POST", "/api/system/cache/clear", "confirm"),
    Operation("recovery_checkpoints", "GET", "/api/recovery", "read"),
    Operation("recovery_create_checkpoint", "POST", "/api/recovery", "confirm"),
    Operation("recovery_verify_checkpoint", "POST", "/api/recovery/{checkpoint_id}/verify", "read"),
    Operation("recovery_restore_checkpoint_copy", "POST", "/api/recovery/{checkpoint_id}/restore-copy", "confirm"),
    Operation("recovery_archives", "GET", PORTABLE_BACKUP_PATH, "read"),
    Operation("recovery_create_archive", "POST", PORTABLE_BACKUP_PATH, "confirm"),
    Operation("recovery_verify_archive", "POST", PORTABLE_BACKUP_ITEM + "/verify", "read"),
    Operation("recovery_download_archive", "GET", PORTABLE_BACKUP_ITEM + "/download", "confirm", "download"),
    Operation("recovery_remove_archive", "DELETE", PORTABLE_BACKUP_ITEM, "confirm"),
    Operation("recovery_restore_archive_copy", "POST", PORTABLE_BACKUP_ITEM + "/restore-copy", "confirm"),
    Operation("recovery_restore_uploaded_copy", "POST", PORTABLE_BACKUP_PATH + "/restore-upload", "confirm", "upload"),
    Operation("manuscript_backups_status", "GET", MANUSCRIPT_BACKUP_PATH, "read"),
    Operation("manuscript_backups_list", "GET", MANUSCRIPT_SNAPSHOTS_PATH, "read"),
    Operation("manuscript_backups_preview", "GET", MANUSCRIPT_SNAPSHOT + "/preview", "read"),
    Operation("manuscript_backups_create", "POST", MANUSCRIPT_BACKUP_PATH + "/backup", "confirm"),
    Operation("manuscript_backups_restore", "POST", MANUSCRIPT_SNAPSHOT + "/restore", "confirm"),
    Operation(
        "manuscript_backups_inspect_upload", "POST", MANUSCRIPT_BACKUP_PATH + "/inspect-upload", "read", "upload"
    ),
    Operation(
        "manuscript_backups_restore_upload", "POST", MANUSCRIPT_BACKUP_PATH + "/restore-upload", "confirm", "upload"
    ),
)


UPLOAD_SOURCES = {
    operation.name: operation.source for operation in OPERATIONS if operation.transfer.startswith("upload")
}
