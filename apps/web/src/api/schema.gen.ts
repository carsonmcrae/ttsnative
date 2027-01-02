/**
 * Purpose: Generated TypeScript types for the local API (do not edit by hand).
 * Scope: Every request/response schema exposed by the FastAPI server.
 * Does NOT belong: Hand-written helpers — regenerate with `npm run api:types`.
 */
export type paths = {
  '/api/agent-reader/ack': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Acknowledge */
    post: operations['acknowledge_api_agent_reader_ack_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent-reader/claim': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Claim */
    post: operations['claim_api_agent_reader_claim_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/document-details/{document_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Inspect Document
     * @description Read a document's details and sections without changing its last opened time.
     */
    get: operations['inspect_document_api_agent_v1_document_details__document_id__get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/documents/upload': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Upload */
    post: operations['upload_api_agent_v1_documents_upload_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/exports': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Start Export */
    post: operations['start_export_api_agent_v1_exports_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/exports/{job_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Export */
    get: operations['get_export_api_agent_v1_exports__job_id__get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/exports/{job_id}/cancel': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Cancel Export */
    post: operations['cancel_export_api_agent_v1_exports__job_id__cancel_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/exports/{job_id}/download': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Download Export */
    get: operations['download_export_api_agent_v1_exports__job_id__download_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/exports/{job_id}/pause': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Pause Export */
    post: operations['pause_export_api_agent_v1_exports__job_id__pause_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/exports/{job_id}/resume': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Resume Export */
    post: operations['resume_export_api_agent_v1_exports__job_id__resume_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/navigation': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Navigation
     * @description Open a named TTSNative section or settings pane in the local app browser.
     */
    post: operations['navigation_api_agent_v1_navigation_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/read-requests': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Read Request */
    post: operations['read_request_api_agent_v1_read_requests_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/read-requests/{request_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Read Progress */
    get: operations['read_progress_api_agent_v1_read_requests__request_id__get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/status': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Status */
    get: operations['status_api_agent_v1_status_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/agent/v1/voices': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Voices */
    get: operations['list_voices_api_agent_v1_voices_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/audio/{key}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Cached Audio
     * @description Play an already-generated clip by its content key (previews, direct media URLs).
     */
    get: operations['cached_audio_api_audio__key__get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/cast-presets': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Presets */
    get: operations['list_presets_api_cast_presets_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/cast-presets/{preset_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete Preset */
    delete: operations['delete_preset_api_cast_presets__preset_id__delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/dictation': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Dictation Status */
    get: operations['dictation_status_api_dictation_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/dictation/install': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Install Dictation */
    post: operations['install_dictation_api_dictation_install_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/dictation/transcribe': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Transcribe */
    post: operations['transcribe_api_dictation_transcribe_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/discovery/search': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Discover
     * @description Find documents, voices, private notes, imported audio and other local library items.
     */
    get: operations['discover_api_discovery_search_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Documents */
    get: operations['list_documents_api_documents_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Document */
    get: operations['get_document_api_documents__document_id__get'];
    put?: never;
    post?: never;
    /** Delete Document */
    delete: operations['delete_document_api_documents__document_id__delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/bookmarks': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Bookmarks */
    get: operations['list_bookmarks_api_documents__document_id__bookmarks_get'];
    put?: never;
    /**
     * Add Bookmark
     * @description Bookmark a sentence; bookmarking it again replaces its note.
     */
    post: operations['add_bookmark_api_documents__document_id__bookmarks_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/bookmarks/{bookmark_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete Bookmark */
    delete: operations['delete_bookmark_api_documents__document_id__bookmarks__bookmark_id__delete'];
    options?: never;
    head?: never;
    /** Update Bookmark */
    patch: operations['update_bookmark_api_documents__document_id__bookmarks__bookmark_id__patch'];
    trace?: never;
  };
  '/api/documents/{document_id}/cast': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /**
     * Update Cast
     * @description Choose the voice for quoted dialogue (null: the reading voice) and whether it is split from narration.
     */
    put: operations['update_cast_api_documents__document_id__cast_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/cast-presets': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Save Preset */
    post: operations['save_preset_api_documents__document_id__cast_presets_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/cast-presets/{preset_id}/apply': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Apply Preset */
    post: operations['apply_preset_api_documents__document_id__cast_presets__preset_id__apply_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/cast/review': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Review Cast */
    get: operations['review_cast_api_documents__document_id__cast_review_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/cast/review/{index}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /** Correct Speaker */
    put: operations['correct_speaker_api_documents__document_id__cast_review__index__put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/characters': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Characters */
    get: operations['list_characters_api_documents__document_id__characters_get'];
    /**
     * Assign Character
     * @description Give a character a voice (or, with null, take it away); a name not found in the text is kept too.
     */
    put: operations['assign_character_api_documents__document_id__characters_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/characters/aliases': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /** Set Character Aliases */
    put: operations['set_character_aliases_api_documents__document_id__characters_aliases_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/cleanup': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Get Cleanup
     * @description What the automatic cleanup found (running headers, footers, page numbers, footnotes, footnote and
     *     citation markers) and the sentences skipped by hand, each with whether it applies now.
     */
    get: operations['get_cleanup_api_documents__document_id__cleanup_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/cleanup/apply': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Apply Cleanup
     * @description Skip everything the cleanup found again.
     */
    post: operations['apply_cleanup_api_documents__document_id__cleanup_apply_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/cleanup/undo': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Undo Cleanup
     * @description Read everything the cleanup skipped again; sentences skipped by hand stay skipped.
     */
    post: operations['undo_cleanup_api_documents__document_id__cleanup_undo_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/comments': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Comments */
    get: operations['get_comments_api_documents__document_id__comments_get'];
    put?: never;
    /** Add Comment */
    post: operations['add_comment_api_documents__document_id__comments_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/comments/{comment_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Remove Comment */
    delete: operations['remove_comment_api_documents__document_id__comments__comment_id__delete'];
    options?: never;
    head?: never;
    /** Change Comment */
    patch: operations['change_comment_api_documents__document_id__comments__comment_id__patch'];
    trace?: never;
  };
  '/api/documents/{document_id}/cover': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Cover */
    get: operations['get_cover_api_documents__document_id__cover_get'];
    /** Upload Cover */
    put: operations['upload_cover_api_documents__document_id__cover_put'];
    post?: never;
    /** Delete Cover */
    delete: operations['delete_cover_api_documents__document_id__cover_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/details': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Details */
    get: operations['get_details_api_documents__document_id__details_get'];
    /** Update Details */
    put: operations['update_details_api_documents__document_id__details_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/document-export': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Download Document */
    get: operations['download_document_api_documents__document_id__document_export_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/editor': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Editor */
    get: operations['get_editor_api_documents__document_id__editor_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/edits': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Save Edit */
    post: operations['save_edit_api_documents__document_id__edits_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/edits/restore': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Restore Edit */
    post: operations['restore_edit_api_documents__document_id__edits_restore_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/ignored-text': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Ignored Text */
    get: operations['ignored_text_api_documents__document_id__ignored_text_get'];
    /** Update Ignored Text */
    put: operations['update_ignored_text_api_documents__document_id__ignored_text_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/markdown-preview': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Preview Saved Markdown */
    post: operations['preview_saved_markdown_api_documents__document_id__markdown_preview_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/media': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Document Media */
    get: operations['document_media_api_documents__document_id__media_get'];
    /** Assign Media */
    put: operations['assign_media_api_documents__document_id__media_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/media/{media_id}/audio': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Document Audio */
    get: operations['document_audio_api_documents__document_id__media__media_id__audio_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/narration-rules': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Narration Rules */
    get: operations['narration_rules_api_documents__document_id__narration_rules_get'];
    /** Update Narration Rules */
    put: operations['update_narration_rules_api_documents__document_id__narration_rules_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/narration-rules/preview': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Preview Narration Rule */
    post: operations['preview_narration_rule_api_documents__document_id__narration_rules_preview_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/page-cleanup': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Page Cleanup */
    get: operations['get_page_cleanup_api_documents__document_id__page_cleanup_get'];
    /** Update Page Cleanup */
    put: operations['update_page_cleanup_api_documents__document_id__page_cleanup_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/preset': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Document Preset
     * @description What the book's reading preset offers this document: voices found here, anchors that resolve, what's applied.
     */
    get: operations['document_preset_api_documents__document_id__preset_get'];
    put?: never;
    post?: never;
    /**
     * Remove Preset
     * @description Take out what the preset wrote; the reader's own voices and styling stay.
     */
    delete: operations['remove_preset_api_documents__document_id__preset_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/preset/apply': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Apply Preset
     * @description Apply the chosen components (voices and speakers today); music and effects are never started here.
     */
    post: operations['apply_preset_api_documents__document_id__preset_apply_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/progress': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /** Save Progress */
    put: operations['save_progress_api_documents__document_id__progress_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/search': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Search Document */
    get: operations['search_document_api_documents__document_id__search_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/sections/{section_index}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Section */
    get: operations['get_section_api_documents__document_id__sections__section_index__get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /** Update Section */
    patch: operations['update_section_api_documents__document_id__sections__section_index__patch'];
    trace?: never;
  };
  '/api/documents/{document_id}/sections/{section_index}/characters': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Get Section Characters
     * @description The named dialogue and assigned voices in the viewed section.
     */
    get: operations['get_section_characters_api_documents__document_id__sections__section_index__characters_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/segments/{index}/audio': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Segment Audio */
    get: operations['segment_audio_api_documents__document_id__segments__index__audio_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/segments/{index}/takes': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Make Take
     * @description Generate another take of one sentence to listen to; keep it by setting the sentence's take.
     */
    post: operations['make_take_api_documents__document_id__segments__index__takes_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/shelf': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /**
     * Update Shelf
     * @description Set a document's folder, favourite, type, genres and tags (fields left out are kept).
     */
    put: operations['update_shelf_api_documents__document_id__shelf_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/sound-effects': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Effects */
    get: operations['list_effects_api_documents__document_id__sound_effects_get'];
    put?: never;
    /** Add Effect */
    post: operations['add_effect_api_documents__document_id__sound_effects_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/sound-effects/{effect_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete Effect */
    delete: operations['delete_effect_api_documents__document_id__sound_effects__effect_id__delete'];
    options?: never;
    head?: never;
    /** Update Effect */
    patch: operations['update_effect_api_documents__document_id__sound_effects__effect_id__patch'];
    trace?: never;
  };
  '/api/documents/{document_id}/sound-effects/analyse': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Analyse Section */
    post: operations['analyse_section_api_documents__document_id__sound_effects_analyse_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/sound-effects/review': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Review Effects */
    post: operations['review_effects_api_documents__document_id__sound_effects_review_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/{document_id}/styles': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Styles */
    get: operations['get_styles_api_documents__document_id__styles_get'];
    /**
     * Update Styles
     * @description Set (or, with null, clear) a voice, effect, sound, style, take, pause or skip on the chosen sentences.
     */
    put: operations['update_styles_api_documents__document_id__styles_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/markdown-preview': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Preview Markdown */
    post: operations['preview_markdown_api_documents_markdown_preview_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/markdown-preview/commit': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Import Markdown */
    post: operations['import_markdown_api_documents_markdown_preview_commit_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/markdown-preview/refresh': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Refresh Markdown */
    post: operations['refresh_markdown_api_documents_markdown_preview_refresh_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/ocr-preview': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Preview Pdf */
    post: operations['preview_pdf_api_documents_ocr_preview_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/ocr-preview/commit': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Import Preview */
    post: operations['import_preview_api_documents_ocr_preview_commit_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/text': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Paste Text */
    post: operations['paste_text_api_documents_text_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/upload': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Upload Document
     * @description Offer local review before saving. Confirmation only applies to the same file bytes.
     */
    post: operations['upload_document_api_documents_upload_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/documents/url': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Import Web Page */
    post: operations['import_web_page_api_documents_url_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/engines': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Engines */
    get: operations['list_engines_api_engines_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/engines/{engine_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Uninstall Engine */
    delete: operations['uninstall_engine_api_engines__engine_id__delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/engines/{engine_id}/install': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Install Engine */
    post: operations['install_engine_api_engines__engine_id__install_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/engines/{engine_id}/performance': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /** Set Engine Preference */
    put: operations['set_engine_preference_api_engines__engine_id__performance_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/engines/{engine_id}/repair': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Repair Engine */
    post: operations['repair_engine_api_engines__engine_id__repair_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/engines/{engine_id}/update': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Update Engine */
    post: operations['update_engine_api_engines__engine_id__update_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/engines/chatterbox/startup': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Chatterbox Startup */
    get: operations['chatterbox_startup_api_engines_chatterbox_startup_get'];
    /** Set Chatterbox Idle */
    put: operations['set_chatterbox_idle_api_engines_chatterbox_startup_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/engines/kokoro/accelerator': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Install Accelerator */
    post: operations['install_accelerator_api_engines_kokoro_accelerator_post'];
    /** Uninstall Accelerator */
    delete: operations['uninstall_accelerator_api_engines_kokoro_accelerator_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/exports': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Exports */
    get: operations['list_exports_api_exports_get'];
    put?: never;
    /** Start Export */
    post: operations['start_export_api_exports_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/exports/{job_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Export */
    get: operations['get_export_api_exports__job_id__get'];
    put?: never;
    post?: never;
    /** Delete Export */
    delete: operations['delete_export_api_exports__job_id__delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/exports/{job_id}/audiobookshelf': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Send To Audiobookshelf */
    post: operations['send_to_audiobookshelf_api_exports__job_id__audiobookshelf_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/exports/{job_id}/cancel': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Cancel Export */
    post: operations['cancel_export_api_exports__job_id__cancel_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/exports/{job_id}/download': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Download Export */
    get: operations['download_export_api_exports__job_id__download_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/exports/{job_id}/pause': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Pause Export */
    post: operations['pause_export_api_exports__job_id__pause_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/exports/{job_id}/resume': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Resume Export */
    post: operations['resume_export_api_exports__job_id__resume_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/exports/document-history': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Document Export History
     * @description List recent document files prepared for download on this computer.
     */
    get: operations['document_export_history_api_exports_document_history_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/exports/history': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Export History */
    get: operations['export_history_api_exports_history_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/exports/queue': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Export Queue */
    get: operations['export_queue_api_exports_queue_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/health': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Health */
    get: operations['health_api_health_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/integrations/audiobookshelf': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Audiobookshelf */
    get: operations['get_audiobookshelf_api_integrations_audiobookshelf_get'];
    /** Save Audiobookshelf */
    put: operations['save_audiobookshelf_api_integrations_audiobookshelf_put'];
    post?: never;
    /** Forget Audiobookshelf */
    delete: operations['forget_audiobookshelf_api_integrations_audiobookshelf_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/integrations/audiobookshelf/test': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Test Audiobookshelf
     * @description Check an address and key (the saved ones, or ones not saved yet) by listing what the key can upload to.
     */
    post: operations['test_audiobookshelf_api_integrations_audiobookshelf_test_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/jobs': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Jobs */
    get: operations['list_jobs_api_jobs_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/jobs/{job_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Job */
    get: operations['get_job_api_jobs__job_id__get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/jobs/{job_id}/cancel': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Cancel Job */
    post: operations['cancel_job_api_jobs__job_id__cancel_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/lan': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Lan Status */
    get: operations['lan_status_api_lan_get'];
    /**
     * Update Lan
     * @description Turn LAN mode on (on the main server's port, on a network the person trusts) or off; turning it off
     *     stops listening at once.
     */
    put: operations['update_lan_api_lan_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/lan/device': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** This Device */
    get: operations['this_device_api_lan_device_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/lan/devices': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Remove All Devices */
    delete: operations['remove_all_devices_api_lan_devices_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/lan/devices/{device_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Remove Device */
    delete: operations['remove_device_api_lan_devices__device_id__delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/lan/pair': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Pair Device
     * @description Pair the device making the request (on the network) with the code shown on the computer.
     */
    post: operations['pair_device_api_lan_pair_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/lan/pairing': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** New Pairing Code */
    post: operations['new_pairing_code_api_lan_pairing_post'];
    /** Cancel Pairing Code */
    delete: operations['cancel_pairing_code_api_lan_pairing_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/lan/pairing/qr.svg': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Pairing Qr */
    get: operations['pairing_qr_api_lan_pairing_qr_svg_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/collections': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Collections */
    get: operations['list_collections_api_library_collections_get'];
    put?: never;
    /** Create Collection */
    post: operations['create_collection_api_library_collections_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/collections/{collection_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /**
     * Delete Collection
     * @description Delete a collection; the documents in it are untouched.
     */
    delete: operations['delete_collection_api_library_collections__collection_id__delete'];
    options?: never;
    head?: never;
    /** Update Collection */
    patch: operations['update_collection_api_library_collections__collection_id__patch'];
    trace?: never;
  };
  '/api/library/collections/{collection_id}/documents': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Set Collection Members */
    post: operations['set_collection_members_api_library_collections__collection_id__documents_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/folders': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Folders */
    get: operations['list_folders_api_library_folders_get'];
    put?: never;
    /** Create Folder */
    post: operations['create_folder_api_library_folders_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/folders/{folder_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /**
     * Delete Folder
     * @description Delete a folder and the folders inside it; their documents move to the folder above.
     */
    delete: operations['delete_folder_api_library_folders__folder_id__delete'];
    options?: never;
    head?: never;
    /**
     * Update Folder
     * @description Rename a folder and/or move it (``parentId`` null puts it at the top level).
     */
    patch: operations['update_folder_api_library_folders__folder_id__patch'];
    trace?: never;
  };
  '/api/library/organize': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Organize Documents
     * @description Move, favourite, classify or tag several documents, and add them to or remove them from collections.
     */
    post: operations['organize_documents_api_library_organize_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/tags': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Tags */
    get: operations['list_tags_api_library_tags_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/works': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Works */
    get: operations['list_works_api_library_works_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/works/{work_id}/cover': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Work Cover */
    get: operations['work_cover_api_library_works__work_id__cover_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/works/{work_id}/hidden': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /**
     * Set Hidden
     * @description Hide a work from Explore (or show it again); the library's documents are untouched.
     */
    put: operations['set_hidden_api_library_works__work_id__hidden_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/works/{work_id}/open': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Open Work
     * @description Add the book to the library (read through the ordinary document pipeline), or return it if it is there.
     */
    post: operations['open_work_api_library_works__work_id__open_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/works/credits': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Credits */
    get: operations['credits_api_library_works_credits_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/works/downloads': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Remove Book Downloads */
    delete: operations['remove_book_downloads_api_library_works_downloads_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/library/works/settings': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Included Book Status */
    get: operations['included_book_status_api_library_works_settings_get'];
    /** Set Included Books */
    put: operations['set_included_books_api_library_works_settings_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/chat': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Assistant Chat */
    post: operations['assistant_chat_api_local_assistant_chat_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/chat/stream': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Stream Chat */
    post: operations['stream_chat_api_local_assistant_chat_stream_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/commands': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Assistant Command */
    post: operations['assistant_command_api_local_assistant_commands_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/commands/catalog': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Command Catalog */
    get: operations['get_command_catalog_api_local_assistant_commands_catalog_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/commands/decision': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Handle Command Decision */
    post: operations['handle_command_decision_api_local_assistant_commands_decision_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/conversation': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Conversation */
    get: operations['get_conversation_api_local_assistant_conversation_get'];
    /** Put Conversation */
    put: operations['put_conversation_api_local_assistant_conversation_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/models': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Assistant Models */
    get: operations['list_assistant_models_api_local_assistant_models_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/settings': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Assistant Settings */
    get: operations['assistant_settings_api_local_assistant_settings_get'];
    /** Save Assistant Settings */
    put: operations['save_assistant_settings_api_local_assistant_settings_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/setup': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Check Setup */
    get: operations['check_setup_api_local_assistant_setup_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/setup/custom': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Custom Assistant Settings */
    get: operations['get_custom_assistant_settings_api_local_assistant_setup_custom_get'];
    /** Save Custom Assistant Settings */
    put: operations['save_custom_assistant_settings_api_local_assistant_setup_custom_put'];
    post?: never;
    /** Forget Custom Assistant Settings */
    delete: operations['forget_custom_assistant_settings_api_local_assistant_setup_custom_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/setup/download': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Download Model */
    post: operations['download_model_api_local_assistant_setup_download_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/setup/model': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Model Details */
    get: operations['model_details_api_local_assistant_setup_model_get'];
    put?: never;
    post?: never;
    /** Remove Model */
    delete: operations['remove_model_api_local_assistant_setup_model_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/setup/privacy': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Set Local Only */
    post: operations['set_local_only_api_local_assistant_setup_privacy_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/setup/verify': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Verify Model */
    post: operations['verify_model_api_local_assistant_setup_verify_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/local-assistant/tools/decision': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Handle Tool Decision */
    post: operations['handle_tool_decision_api_local_assistant_tools_decision_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/manuscripts': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Manuscripts */
    get: operations['list_manuscripts_api_manuscripts_get'];
    put?: never;
    /** Start Manuscript */
    post: operations['start_manuscript_api_manuscripts_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/manuscripts/{manuscript_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Manuscript */
    get: operations['get_manuscript_api_manuscripts__manuscript_id__get'];
    /** Save Manuscript */
    put: operations['save_manuscript_api_manuscripts__manuscript_id__put'];
    post?: never;
    /**
     * Delete Manuscript
     * @description Remove the working manuscript and its internal history, not independent copies.
     */
    delete: operations['delete_manuscript_api_manuscripts__manuscript_id__delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/manuscripts/{manuscript_id}/export': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Export Manuscript */
    get: operations['export_manuscript_api_manuscripts__manuscript_id__export_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/manuscripts/{manuscript_id}/read': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Read Manuscript */
    post: operations['read_manuscript_api_manuscripts__manuscript_id__read_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/manuscripts/{manuscript_id}/revisions': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Manuscript Revisions */
    get: operations['list_manuscript_revisions_api_manuscripts__manuscript_id__revisions_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/manuscripts/{manuscript_id}/revisions/{revision}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Manuscript Revision */
    get: operations['get_manuscript_revision_api_manuscripts__manuscript_id__revisions__revision__get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/manuscripts/{manuscript_id}/revisions/{revision}/restore': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Restore Manuscript Revision */
    post: operations['restore_manuscript_revision_api_manuscripts__manuscript_id__revisions__revision__restore_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/media': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Media */
    get: operations['list_media_api_media_get'];
    put?: never;
    /** Import Media */
    post: operations['import_media_api_media_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/media/{media_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Remove Media */
    delete: operations['remove_media_api_media__media_id__delete'];
    options?: never;
    head?: never;
    /** Edit Media */
    patch: operations['edit_media_api_media__media_id__patch'];
    trace?: never;
  };
  '/api/media/{media_id}/audio': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Preview Media */
    get: operations['preview_media_api_media__media_id__audio_get'];
    /** Replace Media */
    put: operations['replace_media_api_media__media_id__audio_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/preferences': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Preferences */
    get: operations['get_preferences_api_preferences_get'];
    /** Put Preferences */
    put: operations['put_preferences_api_preferences_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/preferences/dialogue': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Dialogue Tags */
    get: operations['get_dialogue_tags_api_preferences_dialogue_get'];
    /** Put Dialogue Tags */
    put: operations['put_dialogue_tags_api_preferences_dialogue_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /** Patch Dialogue Tags */
    patch: operations['patch_dialogue_tags_api_preferences_dialogue_patch'];
    trace?: never;
  };
  '/api/preferences/reset': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Reset Preferences */
    post: operations['reset_preferences_api_preferences_reset_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/pronunciation-dictionary': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Export Dictionary */
    get: operations['export_dictionary_api_pronunciation_dictionary_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/pronunciation-dictionary/clear': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Clear Dictionary */
    post: operations['clear_dictionary_api_pronunciation_dictionary_clear_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/pronunciation-dictionary/import': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Import Dictionary */
    post: operations['import_dictionary_api_pronunciation_dictionary_import_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/pronunciation-preview': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Preview Pronunciation
     * @description Render a word as written, or its respelling, in a voice; play the clip from ``audioUrl``.
     */
    post: operations['preview_pronunciation_api_pronunciation_preview_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/pronunciations': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Pronunciations */
    get: operations['list_pronunciations_api_pronunciations_get'];
    put?: never;
    /** Create Pronunciation */
    post: operations['create_pronunciation_api_pronunciations_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/pronunciations/{rule_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /** Update Pronunciation */
    put: operations['update_pronunciation_api_pronunciations__rule_id__put'];
    post?: never;
    /** Delete Pronunciation */
    delete: operations['delete_pronunciation_api_pronunciations__rule_id__delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/pronunciations/sounds': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Word Sounds
     * @description The sounds of a word, taken apart to be changed, and spellings that produce them.
     */
    post: operations['word_sounds_api_pronunciations_sounds_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Available */
    get: operations['available_api_recovery_get'];
    put?: never;
    /** Create */
    post: operations['create_api_recovery_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/{checkpoint_id}/restore-copy': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Restore Copy */
    post: operations['restore_copy_api_recovery__checkpoint_id__restore_copy_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/{checkpoint_id}/verify': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Verify */
    post: operations['verify_api_recovery__checkpoint_id__verify_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/archives': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Archives */
    get: operations['list_archives_api_recovery_archives_get'];
    put?: never;
    /** Make Archive */
    post: operations['make_archive_api_recovery_archives_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/archives/{archive_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Remove Archive */
    delete: operations['remove_archive_api_recovery_archives__archive_id__delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/archives/{archive_id}/download': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Download Archive */
    get: operations['download_archive_api_recovery_archives__archive_id__download_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/archives/{archive_id}/restore-copy': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Restore Portable */
    post: operations['restore_portable_api_recovery_archives__archive_id__restore_copy_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/archives/{archive_id}/verify': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Verify Portable */
    post: operations['verify_portable_api_recovery_archives__archive_id__verify_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/archives/restore-upload': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Restore Uploaded
     * @description Restore the selected file into a new library without touching the active library.
     */
    post: operations['restore_uploaded_api_recovery_archives_restore_upload_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/manuscripts': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Protection Status */
    get: operations['protection_status_api_recovery_manuscripts_get'];
    /** Protection Settings */
    put: operations['protection_settings_api_recovery_manuscripts_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/manuscripts/backup': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Back Up Manuscripts */
    post: operations['back_up_manuscripts_api_recovery_manuscripts_backup_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/manuscripts/choose-directory': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Choose Backup Directory */
    post: operations['choose_backup_directory_api_recovery_manuscripts_choose_directory_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/manuscripts/inspect-upload': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Inspect Uploaded Backup */
    post: operations['inspect_uploaded_backup_api_recovery_manuscripts_inspect_upload_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/manuscripts/open': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Show Backup Directory */
    post: operations['show_backup_directory_api_recovery_manuscripts_open_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/manuscripts/restore-upload': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Restore Uploaded Backup */
    post: operations['restore_uploaded_backup_api_recovery_manuscripts_restore_upload_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/manuscripts/snapshots': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Backup Snapshots */
    get: operations['backup_snapshots_api_recovery_manuscripts_snapshots_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/manuscripts/snapshots/{snapshot_id}/preview': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Preview Backup */
    get: operations['preview_backup_api_recovery_manuscripts_snapshots__snapshot_id__preview_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/recovery/manuscripts/snapshots/{snapshot_id}/restore': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Restore Backup */
    post: operations['restore_backup_api_recovery_manuscripts_snapshots__snapshot_id__restore_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/setup/components': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Setup Components */
    get: operations['setup_components_api_setup_components_get'];
    put?: never;
    post?: never;
    /** Acknowledge Setup */
    delete: operations['acknowledge_setup_api_setup_components_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/simple-tts/export': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Export Simple Tts */
    post: operations['export_simple_tts_api_simple_tts_export_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/simple-tts/open': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Open Simple Tts File
     * @description Return editable text for Simple TTS without creating a library entry.
     */
    post: operations['open_simple_tts_file_api_simple_tts_open_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/sound-effects/library': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Library */
    get: operations['get_library_api_sound_effects_library_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/speech-api': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Speech Api */
    get: operations['get_speech_api_api_speech_api_get'];
    /** Save Speech Api */
    put: operations['save_speech_api_api_speech_api_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/speech-api/activity': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Speech Api Activity
     * @description Polled by the app shell: cheap, and says nothing beyond on/off and in use.
     */
    get: operations['speech_api_activity_api_speech_api_activity_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/speech-api/token': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Create Token */
    post: operations['create_token_api_speech_api_token_post'];
    /** Revoke Token */
    delete: operations['revoke_token_api_speech_api_token_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/system': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** System Info */
    get: operations['system_info_api_system_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/system/cache/clear': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Clear Cache */
    post: operations['clear_cache_api_system_cache_clear_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/system/error-references': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Record Error Reference
     * @description Write only the allowlisted reference from the app's error UI.
     */
    post: operations['record_error_reference_api_system_error_references_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/system/storage': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Storage Overview */
    get: operations['storage_overview_api_system_storage_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/system/storage/{category}/items': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Storage Items */
    get: operations['storage_items_api_system_storage__category__items_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/system/storage/audio-imports': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Audio Imports */
    get: operations['audio_imports_api_system_storage_audio_imports_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/system/storage/cache-limit': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /** Set Cache Limit */
    put: operations['set_cache_limit_api_system_storage_cache_limit_put'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/system/storage/cleanup': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Cleanup Item */
    post: operations['cleanup_item_api_system_storage_cleanup_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-designer/generations': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Generate */
    post: operations['generate_api_voice_designer_generations_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-designer/generations/{job_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Generation */
    get: operations['generation_api_voice_designer_generations__job_id__get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-designer/generations/{job_id}/candidates/{candidate_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Preview */
    get: operations['preview_api_voice_designer_generations__job_id__candidates__candidate_id__get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-designer/generations/{job_id}/save': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Save */
    post: operations['save_api_voice_designer_generations__job_id__save_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Profiles */
    get: operations['list_profiles_api_voice_profiles_get'];
    put?: never;
    /** Create Profile */
    post: operations['create_profile_api_voice_profiles_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/{profile_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete Profile */
    delete: operations['delete_profile_api_voice_profiles__profile_id__delete'];
    options?: never;
    head?: never;
    /** Update Profile */
    patch: operations['update_profile_api_voice_profiles__profile_id__patch'];
    trace?: never;
  };
  '/api/voice-profiles/{profile_id}/adapter': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /**
     * Remove Tuning
     * @description Stop using a kept fine-tune: the voice speaks as it did before.
     */
    delete: operations['remove_tuning_api_voice_profiles__profile_id__adapter_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/{profile_id}/export': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Export Voice
     * @description The voice as a ``.ttsvoice`` package; ``confirm`` records that the owner chose to share it.
     */
    get: operations['export_voice_api_voice_profiles__profile_id__export_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/{profile_id}/matched-voice': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Create Matched
     * @description A stand-in for a voice whose cloning engine can't be installed: built-in voices at the recording's pitch.
     */
    post: operations['create_matched_api_voice_profiles__profile_id__matched_voice_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/{profile_id}/reference': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Reference Audio */
    get: operations['reference_audio_api_voice_profiles__profile_id__reference_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/{profile_id}/styles': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Build Styles
     * @description Teach a studio voice saved before speaking styles existed how the speaker asks, exclaims and talks.
     */
    post: operations['build_styles_api_voice_profiles__profile_id__styles_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/{profile_id}/styles/restore': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Restore Styles
     * @description Go back to the expression a voice had before its last rebuild (again to return to the newer one).
     */
    post: operations['restore_styles_api_voice_profiles__profile_id__styles_restore_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/{profile_id}/tuning': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Start Tuning
     * @description Fine-tune a studio voice on the takes it kept; the result waits to be compared and kept.
     */
    post: operations['start_tuning_api_voice_profiles__profile_id__tuning_post'];
    /** Discard Tuning */
    delete: operations['discard_tuning_api_voice_profiles__profile_id__tuning_delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/{profile_id}/tuning/keep': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Keep Tuning */
    post: operations['keep_tuning_api_voice_profiles__profile_id__tuning_keep_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/{profile_id}/tuning/samples/{arm}/{index}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Tuning Sample
     * @description A comparison sentence read by the voice as it is (``current``) or with the waiting fine-tune (``tuned``).
     */
    get: operations['tuning_sample_api_voice_profiles__profile_id__tuning_samples__arm___index__get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/analyze': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Analyze Recording */
    post: operations['analyze_recording_api_voice_profiles_analyze_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/blends': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Blends */
    get: operations['list_blends_api_voice_profiles_blends_get'];
    put?: never;
    /**
     * Create Blend
     * @description Mix two to four built-in Kokoro voices into a new voice (weights are normalized).
     */
    post: operations['create_blend_api_voice_profiles_blends_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/blends/{blend_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** Delete Blend */
    delete: operations['delete_blend_api_voice_profiles_blends__blend_id__delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/cleanup-preview': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Preview Cleanup
     * @description A recording with a cleanup applied, as WAV, to compare with the original.
     */
    post: operations['preview_cleanup_api_voice_profiles_cleanup_preview_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/consent': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Consent Statement */
    get: operations['consent_statement_api_voice_profiles_consent_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/import': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Import Voice
     * @description Import a ``.ttsvoice`` package someone shared, once the importer confirms the owner's permission.
     */
    post: operations['import_voice_api_voice_profiles_import_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-profiles/import/preview': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Preview Voice File
     * @description What a ``.ttsvoice`` package holds, checked exactly as an import would be, without saving it.
     */
    post: operations['preview_voice_file_api_voice_profiles_import_preview_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-sessions': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Sessions */
    get: operations['list_sessions_api_voice_sessions_get'];
    put?: never;
    /** Create Session */
    post: operations['create_session_api_voice_sessions_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-sessions/{session_id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Get Session */
    get: operations['get_session_api_voice_sessions__session_id__get'];
    put?: never;
    post?: never;
    /** Delete Session */
    delete: operations['delete_session_api_voice_sessions__session_id__delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-sessions/{session_id}/build': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Build Voice */
    post: operations['build_voice_api_voice_sessions__session_id__build_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-sessions/{session_id}/candidates/{index}/samples/{sample}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Candidate Sample */
    get: operations['candidate_sample_api_voice_sessions__session_id__candidates__index__samples__sample__get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-sessions/{session_id}/finish': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Finish Session */
    post: operations['finish_session_api_voice_sessions__session_id__finish_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-sessions/{session_id}/import': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Import Recording */
    post: operations['import_recording_api_voice_sessions__session_id__import_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-sessions/{session_id}/takes/{number}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /** Save Take */
    put: operations['save_take_api_voice_sessions__session_id__takes__number__put'];
    post?: never;
    /** Delete Take */
    delete: operations['delete_take_api_voice_sessions__session_id__takes__number__delete'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-sessions/{session_id}/takes/{number}/audio': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Take Audio */
    get: operations['take_audio_api_voice_sessions__session_id__takes__number__audio_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-sessions/{session_id}/takes/{number}/previous/audio': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Previous Take Audio */
    get: operations['previous_take_audio_api_voice_sessions__session_id__takes__number__previous_audio_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-sessions/{session_id}/takes/{number}/restore': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Restore Take */
    post: operations['restore_take_api_voice_sessions__session_id__takes__number__restore_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voice-sessions/microphone-check': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Check Microphone */
    post: operations['check_microphone_api_voice_sessions_microphone_check_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voices': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** List Voices */
    get: operations['list_voices_api_voices_get'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/voices/{voice_id}/preview': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Preview Voice */
    post: operations['preview_voice_api_voices__voice_id__preview_post'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
};
export type webhooks = Record<string, never>;
export type components = {
  schemas: {
    /** AbsFolder */
    AbsFolder: {
      /** Id */
      id: string;
      /** Path */
      path: string;
    };
    /** AbsLibrary */
    AbsLibrary: {
      /** Folders */
      folders: components['schemas']['AbsFolder'][];
      /** Id */
      id: string;
      /** Name */
      name: string;
    };
    /** AbsSettingsIn */
    AbsSettingsIn: {
      /** Apikey */
      apiKey?: string | null;
      /** Folderid */
      folderId?: string | null;
      /** Libraryid */
      libraryId?: string | null;
      /** Url */
      url: string;
    };
    /** AbsSettingsOut */
    AbsSettingsOut: {
      /** Configured */
      configured: boolean;
      /** Folderid */
      folderId?: string | null;
      /**
       * Haskey
       * @default false
       */
      hasKey: boolean;
      /** Libraryid */
      libraryId?: string | null;
      /** Url */
      url?: string | null;
    };
    /**
     * AcceleratorInfo
     * @description An optional runtime that can be maintained separately from the speech engine's model.
     */
    AcceleratorInfo: {
      /** Blockedreason */
      blockedReason?: string | null;
      /** Diskbytes */
      diskBytes: number;
      /** Downloadbytes */
      downloadBytes: number;
      /** Jobid */
      jobId?: string | null;
      /** Stagingbytes */
      stagingBytes: number;
      /**
       * Status
       * @enum {string}
       */
      status: 'available' | 'installed' | 'needs_repair' | 'blocked';
    };
    /** AcceleratorInstallRequest */
    AcceleratorInstallRequest: {
      /** Confirmedbytes */
      confirmedBytes: number;
    };
    /** Acknowledge */
    Acknowledge: {
      /** Acktoken */
      ackToken: string;
      /** Errorcode */
      errorCode?: string | null;
      /** Requestid */
      requestId: string;
      /**
       * Status
       * @enum {string}
       */
      status: 'opened' | 'playing' | 'user_action_required' | 'failed';
    };
    /** AddDialogueTags */
    AddDialogueTags: {
      /**
       * @description discriminator enum property added by openapi-typescript
       * @enum {string}
       */
      action: 'add';
      /** Tags */
      tags: string[];
    };
    /** AgentExportRequest */
    AgentExportRequest: {
      /**
       * Captions
       * @default false
       */
      captions: boolean;
      /** Documentid */
      documentId: string;
      /** Firstsection */
      firstSection?: number | null;
      /**
       * Format
       * @default mp3
       * @enum {string}
       */
      format: 'mp3' | 'wav' | 'm4b';
      /** Lastsection */
      lastSection?: number | null;
      /**
       * Layout
       * @default single
       * @enum {string}
       */
      layout: 'single' | 'chapters';
      /**
       * Pace
       * @default 1
       */
      pace: number;
      /**
       * Usecover
       * @default true
       */
      useCover: boolean;
      /** Voiceid */
      voiceId: string;
    };
    /** AnalysisIn */
    AnalysisIn: {
      /**
       * Intensity
       * @default balanced
       * @enum {string}
       */
      intensity: 'minimal' | 'balanced' | 'immersive';
      /** Sectionindex */
      sectionIndex: number;
    };
    /** AnalysisOut */
    AnalysisOut: {
      /** Analyses */
      analyses: components['schemas']['SectionAnalysis'][];
      /** Effects */
      effects: components['schemas']['EffectOut'][];
      /** Sectionindex */
      sectionIndex: number;
      /** Sentences */
      sentences: number;
      /** Suggested */
      suggested: number;
      /** Truncated */
      truncated: boolean;
    };
    /** ArchiveInfo */
    ArchiveInfo: {
      /** Compatible */
      compatible: boolean;
      /** Contents */
      contents: {
        [key: string]: number;
      };
      /** Createdat */
      createdAt: string | null;
      /** Id */
      id: string;
      /** Origin */
      origin?: 'pre-update' | null;
      /** Schemaversion */
      schemaVersion: number | null;
      /** Scope */
      scope: ('essential' | 'complete') | null;
      /** Size */
      size: number;
      /** Sourceversion */
      sourceVersion?: string | null;
    };
    /** AssignmentIn */
    AssignmentIn: {
      kind: components['schemas']['MediaKind'];
      mediaId: components['schemas']['MediaId'] | null;
      /** Sectionindex */
      sectionIndex: number | null;
    };
    /** AssignmentOut */
    AssignmentOut: {
      media: components['schemas']['MediaOut'];
      /** Sectionindex */
      sectionIndex: number | null;
    };
    /** AssistantBrowserAction */
    AssistantBrowserAction: {
      /** Documentid */
      documentId?: string | null;
      /**
       * Kind
       * @enum {string}
       */
      kind: 'navigate' | 'resume';
      /** Path */
      path: string;
      /** Segmentindex */
      segmentIndex?: number | null;
      /** Voiceid */
      voiceId?: string | null;
    };
    /** AssistantBuiltinCommand */
    AssistantBuiltinCommand: {
      /** Command */
      command: string;
      context?: components['schemas']['AssistantContext'] | null;
      /** Conversationid */
      conversationId: string;
      /**
       * Selectedtext
       * @default
       */
      selectedText: string;
    };
    /** AssistantCommandCatalog */
    AssistantCommandCatalog: {
      /** Commands */
      commands: components['schemas']['AssistantCommandEntry'][];
    };
    /** AssistantCommandEntry */
    AssistantCommandEntry: {
      /** Aliases */
      aliases?: string[];
      /** Description */
      description: string;
      /** Group */
      group: string;
      /** Id */
      id: string;
      /** Inserttext */
      insertText: string;
      /** Label */
      label: string;
      /** Requiresapproval */
      requiresApproval: boolean;
      /** Usage */
      usage?: string | null;
    };
    /** AssistantContext */
    AssistantContext: {
      /** Chapterid */
      chapterId?: string | null;
      /** Documentid */
      documentId?: string | null;
      /** Manuscriptid */
      manuscriptId?: string | null;
      /**
       * Screen
       * @default other
       * @enum {string}
       */
      screen: 'library' | 'reader' | 'write' | 'voices' | 'settings' | 'other';
      /** Sectionindex */
      sectionIndex?: number | null;
      /** Segmentindex */
      segmentIndex?: number | null;
    };
    /** AssistantDecision */
    AssistantDecision: {
      /** Approve */
      approve: boolean;
      /** Conversationid */
      conversationId: string;
      /** Ticket */
      ticket: string;
    };
    /** AssistantModelOffer */
    AssistantModelOffer: {
      /** Diskbytes */
      diskBytes: number;
      /** Downloadbytes */
      downloadBytes: number;
      /** Label */
      label: string;
      /** Name */
      name: string;
      /** Rambytes */
      ramBytes: number;
      /**
       * Recommended
       * @default false
       */
      recommended: boolean;
      /** Speed */
      speed: string;
      /** Use */
      use: string;
      /** Vrambytes */
      vramBytes: number;
    };
    /** AssistantProposal */
    AssistantProposal: {
      /** Preview */
      preview: string;
      /** Ticket */
      ticket: string;
      /** Title */
      title: string;
      /** Tool */
      tool: string;
    };
    /** AssistantSetupStatus */
    AssistantSetupStatus: {
      activeDownload?: components['schemas']['JobOut'] | null;
      /** Installerurl */
      installerUrl: string;
      /** Recommendations */
      recommendations: components['schemas']['AssistantModelOffer'][];
      runtime: components['schemas']['LocalRuntime'];
      /** Verified */
      verified: components['schemas']['AssistantVerification'][];
    };
    /** AssistantToolReply */
    AssistantToolReply: {
      /** Actions */
      actions?: components['schemas']['AssistantBrowserAction'][];
      /** Content */
      content: string;
      /** Proposals */
      proposals?: components['schemas']['AssistantProposal'][];
      /** Results */
      results?: components['schemas']['AssistantToolResult'][];
    };
    /** AssistantToolResult */
    AssistantToolResult: {
      /** Data */
      data?: {
        [key: string]: unknown;
      } | null;
      /**
       * Status
       * @enum {string}
       */
      status: 'completed' | 'failed' | 'declined';
      /** Summary */
      summary: string;
      /** Tool */
      tool: string;
    };
    /** AssistantVerification */
    AssistantVerification: {
      /** Digest */
      digest?: string | null;
      /** Model */
      model: string;
      /** Provider */
      provider: string;
      /** Toolsverified */
      toolsVerified: boolean;
    };
    /** AudioImportEvent */
    AudioImportEvent: {
      /**
       * Action
       * @enum {string}
       */
      action: 'imported' | 'replaced';
      kind: components['schemas']['MediaKind'];
      /**
       * Occurredat
       * Format: date-time
       */
      occurredAt: string;
      /** Sizebytes */
      sizeBytes: number;
    };
    /** BlendIn */
    BlendIn: {
      /** Name */
      name: string;
      /** Parts */
      parts: components['schemas']['BlendPart'][];
    };
    /** BlendOut */
    BlendOut: {
      /** Createdat */
      createdAt: string;
      /** Id */
      id: string;
      /** Name */
      name: string;
      /** Parts */
      parts: components['schemas']['BlendPart'][];
      /** Voiceid */
      voiceId: string;
    };
    /** BlendPart */
    BlendPart: {
      /** Voiceid */
      voiceId: string;
      /** Weight */
      weight: number;
    };
    /** BookmarkIn */
    BookmarkIn: {
      /**
       * Note
       * @default
       */
      note: string;
      /** Segmentindex */
      segmentIndex: number;
    };
    /** BookmarkOut */
    BookmarkOut: {
      /** Createdat */
      createdAt: string;
      /** Id */
      id: string;
      /** Note */
      note: string;
      /** Sectionindex */
      sectionIndex: number;
      /** Segmentindex */
      segmentIndex: number;
      /** Text */
      text: string;
    };
    /** BookProtection */
    BookProtection: {
      /** Backuprevision */
      backupRevision: number | null;
      /** Id */
      id: string;
      /** Lastsuccessfulat */
      lastSuccessfulAt: string | null;
      /** Revision */
      revision: number;
      /**
       * State
       * @enum {string}
       */
      state: 'pending' | 'current' | 'failed' | 'disabled';
      /** Title */
      title: string;
    };
    /** CacheLimit */
    CacheLimit: {
      /** Limitmb */
      limitMb: number | null;
    };
    /**
     * CandidateOut
     * @description A voice built from one take, with how closely its test samples matched the session's speaker.
     */
    CandidateOut: {
      /** Index */
      index: number;
      /** Promptid */
      promptId: string | null;
      /** Samples */
      samples: number;
      /** Similarity */
      similarity: number;
      /** Takenumber */
      takeNumber: number;
    };
    /** CastLineUpdate */
    CastLineUpdate: {
      /** Expectedspeaker */
      expectedSpeaker?: string | null;
      quote?: components['schemas']['QuoteTarget'] | null;
      /** Speaker */
      speaker: string | null;
    };
    /** CastPresetIn */
    CastPresetIn: {
      /** Name */
      name: string;
    };
    /** CastPresetOut */
    CastPresetOut: {
      /** Aliases */
      aliases?: {
        [key: string]: string;
      };
      /** Characters */
      characters: {
        [key: string]: string;
      };
      /** Createdat */
      createdAt: string;
      /** Id */
      id: string;
      /** Name */
      name: string;
    };
    /** CastReviewLine */
    CastReviewLine: {
      /** After */
      after?: string | null;
      /** Before */
      before?: string | null;
      /** Detectedspeakers */
      detectedSpeakers?: string[];
      /** Evidence */
      evidence?: string | null;
      /** Index */
      index: number;
      /** Quotes */
      quotes?: components['schemas']['CastReviewQuote'][];
      /** Sectionindex */
      sectionIndex?: number | null;
      /** Sectiontitle */
      sectionTitle?: string | null;
      /**
       * Source
       * @enum {string}
       */
      source: 'detected' | 'manual' | 'preset' | 'unassigned';
      /** Speaker */
      speaker: string | null;
      /** Suggestedspeaker */
      suggestedSpeaker: string | null;
      /** Text */
      text: string;
    };
    /** CastReviewPage */
    CastReviewPage: {
      /** Lines */
      lines: components['schemas']['CastReviewLine'][];
      /** Pagesize */
      pageSize: number;
      /** Total */
      total: number;
    };
    /** CastReviewQuote */
    CastReviewQuote: {
      /** End */
      end: number;
      /** Manualspeaker */
      manualSpeaker: string | null;
      /**
       * Source
       * @enum {string}
       */
      source: 'detected' | 'manual' | 'preset' | 'unassigned';
      /** Speaker */
      speaker: string | null;
      /** Start */
      start: number;
      /** Text */
      text: string;
    };
    /** CastUpdate */
    CastUpdate: {
      /** Dialoguevoiceid */
      dialogueVoiceId?: string | null;
      /** Splitdialogue */
      splitDialogue?: boolean | null;
    };
    /** @enum {string} */
    Category:
      | 'originals'
      | 'reading_text'
      | 'edits'
      | 'audio'
      | 'exports'
      | 'temporary'
      | 'models'
      | 'engines'
      | 'recordings'
      | 'voices'
      | 'books'
      | 'media'
      | 'backups'
      | 'other';
    /** CategoryOut */
    CategoryOut: {
      /**
       * Id
       * @enum {string}
       */
      id:
        | 'weather'
        | 'nature'
        | 'animals'
        | 'doors'
        | 'footsteps'
        | 'household'
        | 'fantasy'
        | 'impacts'
        | 'vehicles'
        | 'ambience'
        | 'mechanical';
      /** Label */
      label: string;
    };
    /** ChangeAssistantModel */
    ChangeAssistantModel: {
      /**
       * Confirm
       * @constant
       */
      confirm: true;
      /** Model */
      model: string;
    };
    /** CharacterAliasesUpdate */
    CharacterAliasesUpdate: {
      /** Aliases */
      aliases: string[];
      /** Name */
      name: string;
    };
    /** CharacterAssignment */
    CharacterAssignment: {
      /** Name */
      name: string;
      /** Voiceid */
      voiceId?: string | null;
    };
    /** CharacterOut */
    CharacterOut: {
      /** Aliases */
      aliases?: string[];
      /** Lines */
      lines: number;
      /** Name */
      name: string;
      /** Sample */
      sample: string | null;
      /** Voiceid */
      voiceId: string | null;
    };
    /** ChatterboxStartup */
    ChatterboxStartup: {
      /**
       * Idle
       * @enum {string}
       */
      idle: 'default' | '30' | '60';
      /**
       * Phase
       * @enum {string}
       */
      phase: 'idle' | 'verifying' | 'loading' | 'ready';
    };
    /** CheckpointInfo */
    CheckpointInfo: {
      /** Compatible */
      compatible: boolean;
      /** Id */
      id: string;
      manifest: components['schemas']['Manifest'] | null;
    };
    /** ClaimRequest */
    ClaimRequest: {
      /** Ticket */
      ticket: string;
    };
    /**
     * Cleanup
     * @description How a microphone's recordings are cleaned up before a voice is made from them.
     */
    Cleanup: {
      /**
       * Bassdb
       * @default 0
       */
      bassDb: number;
      /**
       * Lowcut
       * @default false
       */
      lowCut: boolean;
      /**
       * Noisereduction
       * @default 0
       */
      noiseReduction: number;
      /**
       * Trebledb
       * @default 0
       */
      trebleDb: number;
    };
    /** CleanupItem */
    CleanupItem: {
      /** Applied */
      applied: boolean;
      /** Index */
      index: number;
      /** Markers */
      markers?: string[];
      /**
       * Reason
       * @enum {string}
       */
      reason:
        'header' | 'footer' | 'page_number' | 'footnote_text' | 'footnote' | 'citation' | 'manual';
      /** Sectionindex */
      sectionIndex: number;
      /** Text */
      text: string;
    };
    /** CleanupOut */
    CleanupOut: {
      /** Items */
      items: components['schemas']['CleanupItem'][];
      /** Notice */
      notice?: string | null;
    };
    /** CleanupResult */
    CleanupResult: {
      /**
       * Activeentries
       * @default 0
       */
      activeEntries: number;
      /**
       * Failedentries
       * @default 0
       */
      failedEntries: number;
      /**
       * Recoveredbytes
       * @default 0
       */
      recoveredBytes: number;
      /**
       * Removedentries
       * @default 0
       */
      removedEntries: number;
    };
    /** ClientErrorReference */
    ClientErrorReference: {
      /** Code */
      code: string;
      /** Id */
      id: string;
      /**
       * Source
       * @enum {string}
       */
      source: 'http' | 'query' | 'mutation' | 'page' | 'runtime' | 'dictation';
    };
    /** CollectionIn */
    CollectionIn: {
      /**
       * Description
       * @default
       */
      description: string;
      /** Name */
      name: string;
    };
    /**
     * CollectionMembers
     * @description Documents to add to and remove from a collection; an id in both is removed.
     */
    CollectionMembers: {
      /** Add */
      add?: string[];
      /** Remove */
      remove?: string[];
    };
    /** CollectionOut */
    CollectionOut: {
      /** Createdat */
      createdAt: string;
      /** Description */
      description: string;
      /** Documentcount */
      documentCount: number;
      /** Id */
      id: string;
      /** Name */
      name: string;
      /** Position */
      position: number;
    };
    /** CollectionUpdate */
    CollectionUpdate: {
      /** Description */
      description?: string | null;
      /** Name */
      name?: string | null;
    };
    /** CommentIn */
    CommentIn: {
      /** Body */
      body: string;
      /** Paragraphindex */
      paragraphIndex?: number | null;
      /**
       * Quote
       * @default
       */
      quote: string;
      /** Quoteoffset */
      quoteOffset?: number | null;
      /**
       * Searchable
       * @default false
       */
      searchable: boolean;
      /** Sectionindex */
      sectionIndex: number;
    };
    /** CommentOut */
    CommentOut: {
      /** Body */
      body: string;
      /** Createdat */
      createdAt: string;
      /** Detached */
      detached: boolean;
      /** Id */
      id: string;
      /** Paragraphindex */
      paragraphIndex?: number | null;
      /**
       * Quote
       * @default
       */
      quote: string;
      /** Quoteoffset */
      quoteOffset?: number | null;
      /**
       * Searchable
       * @default false
       */
      searchable: boolean;
      /** Sectionindex */
      sectionIndex: number;
      /** Segmentindex */
      segmentIndex: number | null;
      /** Updatedat */
      updatedAt: string | null;
    };
    /** CommentText */
    CommentText: {
      /** Body */
      body: string;
      /**
       * Searchable
       * @default false
       */
      searchable: boolean;
    };
    /** ConfirmAssistantSetup */
    ConfirmAssistantSetup: {
      /**
       * Confirm
       * @constant
       */
      confirm: true;
    };
    /** ConsentInfo */
    ConsentInfo: {
      /** Statement */
      statement: string;
    };
    /** CustomAssistantSettings */
    CustomAssistantSettings: {
      /** Baseurl */
      baseUrl?: string | null;
      /**
       * Haskey
       * @default false
       */
      hasKey: boolean;
      /** Model */
      model?: string | null;
      /** Revision */
      revision?: string | null;
    };
    /** CustomAssistantUpdate */
    CustomAssistantUpdate: {
      /** Apikey */
      apiKey?: string | null;
      /** Baseurl */
      baseUrl: string;
      /** Customrevision */
      customRevision?: string | null;
      /** Model */
      model: string;
    };
    /** DesignCandidate */
    DesignCandidate: {
      /** Id */
      id: string;
      /** Previewurl */
      previewUrl: string;
    };
    /** DesignRequest */
    DesignRequest: {
      /** Count */
      count: number;
      /** Description */
      description: string;
      /** Text */
      text: string;
    };
    /** DesignResult */
    DesignResult: {
      /** Candidates */
      candidates: components['schemas']['DesignCandidate'][];
      job: components['schemas']['JobOut'];
    };
    /** DetailsIn */
    DetailsIn: {
      /** Author */
      author?: string | null;
      /** Description */
      description?: string | null;
      /** Narrator */
      narrator?: string | null;
    };
    /** DetailsOut */
    DetailsOut: {
      /** Author */
      author?: string | null;
      /** Description */
      description?: string | null;
      /**
       * Hascover
       * @default false
       */
      hasCover: boolean;
      /** Narrator */
      narrator?: string | null;
    };
    /** DeviceOut */
    DeviceOut: {
      /** Address */
      address: string | null;
      /** Createdat */
      createdAt: string;
      /** Expired */
      expired: boolean;
      /** Expiresat */
      expiresAt: string;
      /** Id */
      id: string;
      /** Lastseenat */
      lastSeenAt: string | null;
      /** Name */
      name: string;
      /** Refusedaddress */
      refusedAddress?: string | null;
      /** Refusedat */
      refusedAt?: string | null;
    };
    /** DeviceRequest */
    DeviceRequest: {
      /**
       * Preference
       * @enum {string}
       */
      preference: 'auto' | 'cpu' | 'gpu' | 'cuda';
    };
    /**
     * DialogueTags
     * @description Extra literal words or short phrases that introduce quoted dialogue.
     */
    DialogueTags: {
      /** Tags */
      tags?: string[];
    };
    /** DictationStatus */
    DictationStatus: {
      /** Buildtoolsready */
      buildToolsReady?: boolean | null;
      /** Installed */
      installed: boolean;
      /**
       * Setup
       * @enum {string}
       */
      setup: 'windows-package' | 'source-build' | 'configured-runtime' | 'unsupported';
      /** Supported */
      supported: boolean;
    };
    /**
     * DictionaryClear
     * @description Refuse a destructive request based on an old snapshot of the library rules.
     */
    DictionaryClear: {
      /** Expectedruleids */
      expectedRuleIds: string[];
    };
    /** DictionaryImport */
    DictionaryImport: {
      /** Added */
      added: number;
      /** Skipped */
      skipped: number;
    };
    /** DirectoryChoice */
    DirectoryChoice: {
      /** Directory */
      directory: string | null;
    };
    /** DiscoveryResults */
    DiscoveryResults: {
      /** Hits */
      hits: components['schemas']['ltts__discovery__search__SearchHit'][];
      /**
       * Partial
       * @default false
       */
      partial: boolean;
    };
    /** DocumentDetail */
    DocumentDetail: {
      /** Author */
      author: string | null;
      /** Bundledworkid */
      bundledWorkId?: string | null;
      /** Charcount */
      charCount: number;
      /** Createdat */
      createdAt: string;
      /** Estimatedseconds */
      estimatedSeconds: number;
      /** Filename */
      filename: string | null;
      /** Filetype */
      fileType: string;
      /**
       * Hascover
       * @default false
       */
      hasCover: boolean;
      /** Id */
      id: string;
      /** Language */
      language?: string | null;
      /** Lastopenedat */
      lastOpenedAt: string | null;
      /** Pagecount */
      pageCount: number | null;
      progress?: components['schemas']['ReadingProgress'] | null;
      /** Retainedsourcebytes */
      retainedSourceBytes?: number | null;
      /** Sectioncount */
      sectionCount: number;
      /** Sections */
      sections: components['schemas']['SectionOut'][];
      /** Segmentcount */
      segmentCount: number;
      shelf: components['schemas']['ShelfFacets'];
      /** Sizebytes */
      sizeBytes: number;
      /** Spokencharcount */
      spokenCharCount: number;
      /** Spokenwordcount */
      spokenWordCount: number;
      /** Title */
      title: string;
      /** Warnings */
      warnings: string[];
      /** Wordcount */
      wordCount: number;
    };
    /** DocumentEffectsOut */
    DocumentEffectsOut: {
      /** Analyses */
      analyses: components['schemas']['SectionAnalysis'][];
      /** Effects */
      effects: components['schemas']['EffectOut'][];
    };
    /** DocumentExportEntry */
    DocumentExportEntry: {
      /**
       * Createdat
       * Format: date-time
       */
      createdAt: string;
      /** Documentid */
      documentId: string;
      /** Filename */
      fileName: string;
      /**
       * Format
       * @enum {string}
       */
      format: 'original' | 'txt' | 'markdown' | 'html' | 'docx';
      /** Id */
      id: string;
      /** Title */
      title: string;
    };
    /** DocumentStylesOut */
    DocumentStylesOut: {
      /** Dialoguevoiceid */
      dialogueVoiceId: string | null;
      /** Revision */
      revision: string;
      /** Segments */
      segments: components['schemas']['SegmentStyleOut'][];
      /**
       * Splitdialogue
       * @default true
       */
      splitDialogue: boolean;
    };
    /** DocumentSummary */
    DocumentSummary: {
      /** Author */
      author: string | null;
      /** Bundledworkid */
      bundledWorkId?: string | null;
      /** Charcount */
      charCount: number;
      /** Createdat */
      createdAt: string;
      /** Estimatedseconds */
      estimatedSeconds: number;
      /** Filename */
      filename: string | null;
      /** Filetype */
      fileType: string;
      /**
       * Hascover
       * @default false
       */
      hasCover: boolean;
      /** Id */
      id: string;
      /** Language */
      language?: string | null;
      /** Lastopenedat */
      lastOpenedAt: string | null;
      /** Pagecount */
      pageCount: number | null;
      progress?: components['schemas']['ReadingProgress'] | null;
      /** Retainedsourcebytes */
      retainedSourceBytes?: number | null;
      /** Sectioncount */
      sectionCount: number;
      /** Segmentcount */
      segmentCount: number;
      shelf: components['schemas']['ShelfFacets'];
      /** Sizebytes */
      sizeBytes: number;
      /** Spokencharcount */
      spokenCharCount: number;
      /** Spokenwordcount */
      spokenWordCount: number;
      /** Title */
      title: string;
      /** Wordcount */
      wordCount: number;
    };
    /** EditorState */
    EditorState: {
      /** Hassource */
      hasSource: boolean;
      /** History */
      history: components['schemas']['EditOut'][];
      /** Version */
      version: number;
    };
    /** EditOut */
    EditOut: {
      /**
       * Action
       * @enum {string}
       */
      action: 'edit' | 'undo' | 'redo' | 'restore';
      /** Active */
      active: boolean;
      /** After */
      after: string;
      /** Before */
      before: string;
      /** Createdat */
      createdAt: string;
      /**
       * Indentationchanged
       * @default false
       */
      indentationChanged: boolean;
      /** Paragraphindex */
      paragraphIndex: number;
      /** Sectionindex */
      sectionIndex: number;
      /** Version */
      version: number;
    };
    /** EditRequest */
    EditRequest: {
      /** Expectedtext */
      expectedText?: string | null;
      /** Expectedversion */
      expectedVersion: number;
      /** Indentation */
      indentation?: ('indent' | 'no-indent') | null;
      /** Paragraphindex */
      paragraphIndex: number;
      /** Sectionindex */
      sectionIndex: number;
      /** Text */
      text: string;
    };
    /** EffectIn */
    EffectIn: {
      /**
       * Offsetms
       * @default 0
       */
      offsetMs: number;
      /**
       * Position
       * @default 0
       */
      position: number;
      /** Segmentindex */
      segmentIndex: number;
      /** Soundid */
      soundId: string;
      /** Untilsegment */
      untilSegment?: number | null;
      /** Volume */
      volume?: number | null;
    };
    /** EffectOut */
    EffectOut: {
      /** Confidence */
      confidence: number | null;
      /** Createdat */
      createdAt: string;
      /** Enabled */
      enabled: boolean;
      /** Event */
      event: string;
      /** Id */
      id: string;
      /** Offsetms */
      offsetMs: number;
      /**
       * Origin
       * @enum {string}
       */
      origin: 'suggested' | 'manual' | 'preset';
      /** Position */
      position: number;
      /** Sectionindex */
      sectionIndex: number;
      /** Segmentindex */
      segmentIndex: number;
      /** Soundid */
      soundId: string;
      /** Stale */
      stale: boolean;
      /**
       * Status
       * @enum {string}
       */
      status: 'suggested' | 'accepted' | 'dismissed';
      /** Text */
      text: string;
      /** Untilsegment */
      untilSegment: number | null;
      /** Updatedat */
      updatedAt: string;
      /** Volume */
      volume: number;
    };
    /** EffectUpdate */
    EffectUpdate: {
      /** Enabled */
      enabled?: boolean | null;
      /** Offsetms */
      offsetMs?: number | null;
      /** Position */
      position?: number | null;
      /** Soundid */
      soundId?: string | null;
      /** Untilsegment */
      untilSegment?: number | null;
      /** Volume */
      volume?: number | null;
    };
    /**
     * EngineControl
     * @description A user-adjustable synthesis parameter the engine genuinely supports.
     */
    EngineControl: {
      /** Default */
      default: number;
      /** Label */
      label: string;
      /** Maximum */
      maximum: number;
      /** Minimum */
      minimum: number;
      /**
       * Name
       * @constant
       */
      name: 'pace';
      /** Step */
      step: number;
    };
    /** EngineInfo */
    EngineInfo: {
      /** Blockedreason */
      blockedReason?: string | null;
      /** Controls */
      controls: components['schemas']['EngineControl'][];
      /** Damagedfiles */
      damagedFiles?: string[];
      /** Description */
      description: string;
      /** Device */
      device: string | null;
      /**
       * Exactsounds
       * @default false
       */
      exactSounds: boolean;
      /** Hardwarenote */
      hardwareNote: string;
      /** Id */
      id: string;
      /** Installedbytes */
      installedBytes: number;
      /** Installjobid */
      installJobId?: string | null;
      /** Installoptions */
      installOptions: components['schemas']['InstallOption'][];
      /** Languages */
      languages: string[];
      /** License */
      license: string;
      /** Name */
      name: string;
      /** Optional */
      optional: boolean;
      performance?: components['schemas']['EnginePerformance'] | null;
      /** Samplerate */
      sampleRate: number;
      /**
       * Status
       * @enum {string}
       */
      status: 'ready' | 'not_installed' | 'installing' | 'needs_repair' | 'error';
      /** Statusmessage */
      statusMessage: string;
      /** Supportscloning */
      supportsCloning: boolean;
      /**
       * Updateavailable
       * @default false
       */
      updateAvailable: boolean;
    };
    /**
     * EnginePerformance
     * @description The installed runtime, initialized device and most recent inference are separate facts.
     */
    EnginePerformance: {
      accelerator?: components['schemas']['AcceleratorInfo'] | null;
      /** Diagnosticcode */
      diagnosticCode?: string | null;
      /** Initializeddevice */
      initializedDevice?: string | null;
      /** Lastinferencedevice */
      lastInferenceDevice?: string | null;
      /** Notice */
      notice?: string | null;
      /** Preference */
      preference?: ('auto' | 'cpu' | 'gpu' | 'cuda') | null;
      /** Recommendation */
      recommendation: string;
      /** Runtime */
      runtime?: string | null;
    };
    /** EventOut */
    EventOut: {
      /**
       * Category
       * @enum {string}
       */
      category:
        | 'weather'
        | 'nature'
        | 'animals'
        | 'doors'
        | 'footsteps'
        | 'household'
        | 'fantasy'
        | 'impacts'
        | 'vehicles'
        | 'ambience'
        | 'mechanical';
      /** Id */
      id: string;
      /** Label */
      label: string;
      /** Loop */
      loop: boolean;
    };
    /**
     * ExportHistoryOut
     * @description One page of inactive exports and the number that match the search.
     */
    ExportHistoryOut: {
      /** Items */
      items: components['schemas']['ExportOut'][];
      /** Total */
      total: number;
    };
    /**
     * ExportOut
     * @description An export job with what its working folder already holds.
     */
    ExportOut: {
      /**
       * Format
       * @enum {string}
       */
      format: 'wav' | 'mp3' | 'm4b' | 'epub';
      job: components['schemas']['JobOut'];
      /** Queueposition */
      queuePosition?: number | null;
      /** Savedsentences */
      savedSentences: number;
      /** Sentences */
      sentences: number;
      /**
       * Stale
       * @default false
       */
      stale: boolean;
      /** Title */
      title: string;
      /** Workingbytes */
      workingBytes: number;
    };
    /**
     * ExportQueueOut
     * @description How busy exporting is, and why a new export (or a resume) can't start now.
     */
    ExportQueueOut: {
      /** Blocked */
      blocked: ('queue_full' | 'low_disk') | null;
      /** Freebytes */
      freeBytes: number;
      /** Maxrunning */
      maxRunning: number;
      /** Maxwaiting */
      maxWaiting: number;
      /** Reservebytes */
      reserveBytes: number;
      /** Running */
      running: number;
      timing?: components['schemas']['ExportTimingOut'] | null;
      /** Voicejobrunning */
      voiceJobRunning: boolean;
      /** Waiting */
      waiting: number;
    };
    /** ExportRequest */
    ExportRequest: {
      /**
       * Captions
       * @default false
       */
      captions: boolean;
      /** Documentid */
      documentId: string;
      /** Firstsection */
      firstSection?: number | null;
      /**
       * Format
       * @default mp3
       * @enum {string}
       */
      format: 'wav' | 'mp3' | 'm4b' | 'epub';
      /** Lastsection */
      lastSection?: number | null;
      /**
       * Layout
       * @default single
       * @enum {string}
       */
      layout: 'single' | 'chapters';
      /**
       * Pace
       * @default 1
       */
      pace: number;
      /**
       * Usecover
       * @default true
       */
      useCover: boolean;
      /** Voiceid */
      voiceId: string;
    };
    /**
     * ExportTimingOut
     * @description Live times for the current run. Estimates cover generation, before final file assembly.
     */
    ExportTimingOut: {
      /** Chapter */
      chapter: number | null;
      /** Chapterremainings */
      chapterRemainingS: number | null;
      /** Elapseds */
      elapsedS: number;
      /** Jobid */
      jobId: string;
      /** Queueremainings */
      queueRemainingS: number | null;
    };
    /** Featured */
    Featured: {
      /** Blurb */
      blurb: string;
      /** Presetid */
      presetId: string;
    };
    /** FinishRequest */
    FinishRequest: {
      /** Candidate */
      candidate: number;
      /** Consent */
      consent: boolean;
      /**
       * Delivery
       * @default natural
       * @enum {string}
       */
      delivery: 'steady' | 'natural' | 'expressive';
      /** Name */
      name: string;
    };
    /** FolderIn */
    FolderIn: {
      /** Name */
      name: string;
      /** Parentid */
      parentId?: string | null;
    };
    /** FolderOut */
    FolderOut: {
      /** Createdat */
      createdAt: string;
      /** Documentcount */
      documentCount: number;
      /** Id */
      id: string;
      /** Name */
      name: string;
      /** Parentid */
      parentId: string | null;
      /** Position */
      position: number;
    };
    /**
     * FolderUpdate
     * @description A new name and/or a new place: ``parent_id`` null (sent) moves the folder to the top.
     */
    FolderUpdate: {
      /** Name */
      name?: string | null;
      /** Parentid */
      parentId?: string | null;
    };
    /** GpuInfo */
    GpuInfo: {
      /** Availablememorymb */
      availableMemoryMb?: number | null;
      /** Memorymb */
      memoryMb: number | null;
      /** Name */
      name: string;
      /** Vendor */
      vendor: string;
    };
    /** Health */
    Health: {
      /** Status */
      status: string;
      /** Version */
      version: string;
    };
    /** HiddenUpdate */
    HiddenUpdate: {
      /** Hidden */
      hidden: boolean;
    };
    /** HTTPValidationError */
    HTTPValidationError: {
      /** Detail */
      detail?: components['schemas']['ValidationError'][];
    };
    /** IdleRequest */
    IdleRequest: {
      /**
       * Idle
       * @enum {string}
       */
      idle: 'default' | '30' | '60';
    };
    /** IgnoredRange */
    IgnoredRange: {
      /** End */
      end: number;
      /** Index */
      index: number;
      /** Start */
      start: number;
    };
    /** IgnoredTextOut */
    IgnoredTextOut: {
      /** Ranges */
      ranges: components['schemas']['IgnoredRange'][];
      /** Revision */
      revision: string;
    };
    /** IgnoredTextUpdate */
    IgnoredTextUpdate: {
      /** Expectedrevision */
      expectedRevision: string;
      /** Ignored */
      ignored: boolean;
      /** Ranges */
      ranges: components['schemas']['IgnoreSelection'][];
      /** Sectionindex */
      sectionIndex: number;
    };
    /** IgnoreSelection */
    IgnoreSelection: {
      /** End */
      end: number;
      /** Expectedtext */
      expectedText: string;
      /** Index */
      index: number;
      /** Start */
      start: number;
    };
    /** IncludedBooksChoice */
    IncludedBooksChoice: {
      /** Enabled */
      enabled: boolean;
    };
    /** IncludedBooksStatus */
    IncludedBooksStatus: {
      /** Bundled */
      bundled: boolean;
      /** Bundledbytes */
      bundledBytes: number;
      /** Bundledcount */
      bundledCount: number;
      /** Downloadedbytes */
      downloadedBytes: number;
      /** Downloadedcount */
      downloadedCount: number;
      /** Enabled */
      enabled: boolean;
      /** Librarybytes */
      libraryBytes: number;
      /** Librarycount */
      libraryCount: number;
    };
    /** InstallOption */
    InstallOption: {
      /** Description */
      description: string;
      /** Diskbytes */
      diskBytes: number;
      /** Downloadbytes */
      downloadBytes: number;
      /** Id */
      id: string;
      /** Label */
      label: string;
      /** Recommended */
      recommended: boolean;
    };
    /** InstallRequest */
    InstallRequest: {
      /** Option */
      option?: string | null;
    };
    /** JobOut */
    JobOut: {
      /** Createdat */
      createdAt: string;
      /** Errorcode */
      errorCode: string | null;
      /** Id */
      id: string;
      /** Kind */
      kind: string;
      /** Message */
      message: string;
      /** Payload */
      payload: {
        [key: string]: unknown;
      };
      /** Progress */
      progress: number;
      /** Result */
      result: {
        [key: string]: unknown;
      } | null;
      status: components['schemas']['JobStatus'];
      /** Updatedat */
      updatedAt: string;
    };
    /**
     * JobStatus
     * @enum {string}
     */
    JobStatus:
      'queued' | 'running' | 'succeeded' | 'failed' | 'canceled' | 'interrupted' | 'paused';
    /** LanStatus */
    LanStatus: {
      /** Address */
      address: string | null;
      /** Addresses */
      addresses: components['schemas']['NetworkAddress'][];
      /** Category */
      category?: ('private' | 'domain') | null;
      /** Devices */
      devices: components['schemas']['DeviceOut'][];
      /** Enabled */
      enabled: boolean;
      /** Interface */
      interface: string | null;
      /**
       * Networkcheck
       * @default confirm
       * @enum {string}
       */
      networkCheck: 'category' | 'confirm';
      pairing: components['schemas']['PairingOut'] | null;
      /** Port */
      port: number | null;
      /** Turnedoff */
      turnedOff?: ('network_changed' | 'network_public' | 'network_unknown') | null;
      /** Url */
      url: string | null;
    };
    /** LanUpdate */
    LanUpdate: {
      /** Address */
      address?: string | null;
      /** Enabled */
      enabled: boolean;
      /**
       * Trustednetwork
       * @default false
       */
      trustedNetwork: boolean;
    };
    /**
     * LargeDocumentReview
     * @description A local import choice. No library row or temporary upload is retained.
     */
    LargeDocumentReview: {
      /** Chapters */
      chapters: string[];
      /** Characters */
      characters: number | null;
      /** Digest */
      digest: string;
      /** Threshold */
      threshold: number;
    };
    /** LibraryOut */
    LibraryOut: {
      /** Categories */
      categories: components['schemas']['CategoryOut'][];
      /** Events */
      events: components['schemas']['EventOut'][];
      /** Sounds */
      sounds: components['schemas']['SoundOut'][];
      /** Version */
      version: number;
    };
    /** Licence */
    Licence: {
      /** Name */
      name: string;
      /** Url */
      url: string;
    };
    /** LocalAssistantChat */
    LocalAssistantChat: {
      /** Messages */
      messages: components['schemas']['LocalAssistantMessage'][];
      /** Model */
      model: string;
      /**
       * Selectedtext
       * @default
       */
      selectedText: string;
    };
    /** LocalAssistantCheck */
    LocalAssistantCheck: {
      /** Message */
      message: string;
      model: components['schemas']['LocalModel'];
      /** Responsems */
      responseMs: number;
      /** Toolsverified */
      toolsVerified: boolean;
    };
    /** LocalAssistantConfig */
    LocalAssistantConfig: {
      /**
       * Allowappactions
       * @default false
       */
      allowAppActions: boolean;
      /**
       * Enabled
       * @default false
       */
      enabled: boolean;
      /**
       * Rememberchat
       * @default false
       */
      rememberChat: boolean;
      /** Selectedmodel */
      selectedModel?: string | null;
      /**
       * Selectedprovider
       * @default ollama
       * @enum {string}
       */
      selectedProvider: 'ollama' | 'llama-cpp' | 'custom';
      /**
       * Showlauncher
       * @default true
       */
      showLauncher: boolean;
    };
    /** LocalAssistantMessage */
    LocalAssistantMessage: {
      /** Content */
      content: string;
      /**
       * Role
       * @enum {string}
       */
      role: 'user' | 'assistant';
    };
    /** LocalAssistantModels */
    LocalAssistantModels: {
      /** Models */
      models: string[];
    };
    /** LocalAssistantReply */
    LocalAssistantReply: {
      /** Content */
      content: string;
    };
    /** LocalAssistantTurn */
    LocalAssistantTurn: {
      /** Confirmcustomdata */
      confirmCustomData?: true | null;
      context?: components['schemas']['AssistantContext'] | null;
      /** Conversationid */
      conversationId: string;
      /** Customrevision */
      customRevision?: string | null;
      /** Messages */
      messages: components['schemas']['LocalAssistantMessage'][];
      /** Model */
      model: string;
      /**
       * Provider
       * @default ollama
       */
      provider: string;
      /**
       * Selectedtext
       * @default
       */
      selectedText: string;
      /**
       * Useapptools
       * @default false
       */
      useAppTools: boolean;
    };
    /** LocalModel */
    LocalModel: {
      /**
       * Chat
       * @default true
       */
      chat: boolean;
      /** Contexttokens */
      contextTokens?: number | null;
      /** Digest */
      digest?: string | null;
      /** Name */
      name: string;
      /** Sizebytes */
      sizeBytes?: number | null;
      /**
       * Streaming
       * @default false
       */
      streaming: boolean;
      /**
       * Structuredoutput
       * @default false
       */
      structuredOutput: boolean;
      /**
       * Thinking
       * @default false
       */
      thinking: boolean;
      /**
       * Toolcalling
       * @default false
       */
      toolCalling: boolean;
    };
    /** LocalRuntime */
    LocalRuntime: {
      /** Models */
      models?: components['schemas']['LocalModel'][];
      /** Provider */
      provider: string;
      /**
       * State
       * @enum {string}
       */
      state:
        'missing' | 'not_running' | 'needs_update' | 'cloud_enabled' | 'network_exposed' | 'ready';
      /** Version */
      version?: string | null;
    };
    /** SearchHit */
    ltts__discovery__search__SearchHit: {
      /** Documentid */
      documentId?: string | null;
      /** Id */
      id: string;
      /**
       * Kind
       * @enum {string}
       */
      kind:
        | 'document'
        | 'work'
        | 'content'
        | 'voice'
        | 'character'
        | 'cast'
        | 'bookmark'
        | 'comment'
        | 'tag'
        | 'pronunciation'
        | 'media';
      /** Segmentidx */
      segmentIdx?: number | null;
      /** Subtitle */
      subtitle?: string | null;
      /** Title */
      title: string;
    };
    /** SearchHit */
    ltts__documents__schemas__SearchHit: {
      /** Sectionindex */
      sectionIndex: number;
      /** Segmentindex */
      segmentIndex: number;
      /** Text */
      text: string;
    };
    /** Manifest */
    Manifest: {
      /**
       * Createdat
       * Format: date-time
       */
      createdAt: string;
      /**
       * Format
       * @constant
       */
      format: 1;
      /**
       * Scope
       * @constant
       */
      scope: 'local-database';
      /** Sha256 */
      sha256: string;
      /** Size */
      size: number;
      /** Sourceschema */
      sourceSchema: number;
      /** Targetschema */
      targetSchema: number;
    };
    /** ManualBackup */
    ManualBackup: {
      /** Manuscriptid */
      manuscriptId?: string | null;
    };
    /** Manuscript */
    Manuscript: {
      /** Author */
      author: string;
      /** Chaptercount */
      chapterCount: number;
      /** Chapters */
      chapters: components['schemas']['ManuscriptChapter'][];
      /** Createdat */
      createdAt: string;
      /** Createdatinferred */
      createdAtInferred: boolean;
      /** Id */
      id: string;
      /** Revision */
      revision: number;
      /** Title */
      title: string;
      /** Updatedat */
      updatedAt: string;
      /** Wordcount */
      wordCount: number;
    };
    /** ManuscriptChapter */
    ManuscriptChapter: {
      /** Id */
      id: string;
      /** Text */
      text: string;
      /** Title */
      title: string;
    };
    /** ManuscriptRevision */
    ManuscriptRevision: {
      /** Author */
      author: string;
      /** Chaptercount */
      chapterCount: number;
      /**
       * Reason
       * @enum {string}
       */
      reason: 'created' | 'saved' | 'restored';
      /** Revision */
      revision: number;
      /** Savedat */
      savedAt: string;
      /** Title */
      title: string;
      /** Wordcount */
      wordCount: number;
    };
    /** ManuscriptStart */
    ManuscriptStart: {
      /** Title */
      title: string;
    };
    /** ManuscriptSummary */
    ManuscriptSummary: {
      /** Author */
      author: string;
      /** Chaptercount */
      chapterCount: number;
      /** Createdat */
      createdAt: string;
      /** Createdatinferred */
      createdAtInferred: boolean;
      /** Id */
      id: string;
      /** Revision */
      revision: number;
      /** Title */
      title: string;
      /** Updatedat */
      updatedAt: string;
      /** Wordcount */
      wordCount: number;
    };
    /** ManuscriptWrite */
    ManuscriptWrite: {
      /** Author */
      author: string;
      /** Chapters */
      chapters: components['schemas']['ManuscriptChapter'][];
      /** Revision */
      revision: number;
      /** Title */
      title: string;
    };
    /** MarkdownPreview */
    MarkdownPreview: {
      /** Id */
      id: string;
      reading: components['schemas']['MarkdownReadingPreview'];
      /** Text */
      text: string;
    };
    /** MarkdownPreviewBlock */
    MarkdownPreviewBlock: {
      /**
       * Kind
       * @enum {string}
       */
      kind: 'heading' | 'paragraph';
      /** Text */
      text: string;
    };
    /** MarkdownPreviewInput */
    MarkdownPreviewInput: {
      /** Previewid */
      previewId: string;
      /** Text */
      text?: string | null;
    };
    /** MarkdownReadingPreview */
    MarkdownReadingPreview: {
      /** Blocks */
      blocks: components['schemas']['MarkdownPreviewBlock'][];
      /** Title */
      title: string;
      /** Truncated */
      truncated: boolean;
    };
    /** MatchedVoiceIn */
    MatchedVoiceIn: {
      /** Tone */
      tone?: ('deeper' | 'lighter') | null;
    };
    /** MatchedVoiceOut */
    MatchedVoiceOut: {
      blend: components['schemas']['BlendOut'];
      /** Othertone */
      otherTone: ('deeper' | 'lighter') | null;
      /**
       * Tone
       * @enum {string}
       */
      tone: 'deeper' | 'lighter';
    };
    MediaId: string;
    /** @enum {string} */
    MediaKind: 'music' | 'effect';
    /** MediaOptions */
    MediaOptions: {
      /** Fadems */
      fadeMs: number;
      /** Loop */
      loop: boolean;
      name: components['schemas']['Name'];
      /** Tags */
      tags: components['schemas']['Tag'][];
      /** Volume */
      volume: number;
    };
    /** MediaOut */
    MediaOut: {
      /** Available */
      available: boolean;
      /** Durationseconds */
      durationSeconds: number;
      /** Fadems */
      fadeMs: number;
      /** Id */
      id: string;
      kind: components['schemas']['MediaKind'];
      /** Loop */
      loop: boolean;
      name: components['schemas']['Name'];
      /** Revision */
      revision: string;
      /** Sizebytes */
      sizeBytes: number;
      /** Tags */
      tags: components['schemas']['Tag'][];
      /** Volume */
      volume: number;
    };
    Name: string;
    /** NarrationRule */
    NarrationRule: {
      /**
       * Emphasis
       * @deprecated
       * @description Legacy gain setting retained for compatibility with saved rules. It has no effect on narration.
       */
      emphasis?: ('subtle' | 'moderate') | null;
      /** Enabled */
      enabled: boolean;
      /**
       * Trigger
       * @enum {string}
       */
      trigger: 'bold' | 'italic' | 'paragraph' | 'heading';
      /** Value */
      value: number;
    };
    /** NarrationRulePreview */
    NarrationRulePreview: {
      /**
       * Original
       * @default false
       */
      original: boolean;
      /** Pace */
      pace: number;
      rule: components['schemas']['NarrationRule'];
      /** Voiceid */
      voiceId: string;
    };
    /** NarrationRulesOut */
    NarrationRulesOut: {
      /** Revision */
      revision: string;
      /** Rules */
      rules: components['schemas']['NarrationRule'][];
    };
    /** NarrationRulesUpdate */
    NarrationRulesUpdate: {
      /** Expectedrevision */
      expectedRevision: string;
      /** Rules */
      rules: components['schemas']['NarrationRule'][];
    };
    /** NavigationRequest */
    NavigationRequest: {
      /**
       * Section
       * @enum {string}
       */
      section:
        | 'library'
        | 'explore'
        | 'simple-tts'
        | 'voices'
        | 'studio'
        | 'exports'
        | 'write'
        | 'help'
        | 'settings'
        | 'settings-appearance'
        | 'settings-playback'
        | 'settings-pronunciation'
        | 'settings-dialogue'
        | 'settings-engines'
        | 'settings-storage'
        | 'settings-included-books'
        | 'settings-music-effects'
        | 'settings-backup-recovery'
        | 'settings-lan'
        | 'settings-audiobookshelf'
        | 'settings-speech-api'
        | 'settings-privacy'
        | 'settings-about'
        | 'settings-local-assistant'
        | 'settings-optional-components';
    };
    /** NavigationTarget */
    NavigationTarget: {
      /** Path */
      path: string;
    };
    /** NetworkAddress */
    NetworkAddress: {
      /** Address */
      address: string;
      /** Interface */
      interface: string;
      /**
       * Kind
       * @enum {string}
       */
      kind: 'network' | 'virtual' | 'vpn';
    };
    /** NoteUpdate */
    NoteUpdate: {
      /** Note */
      note: string;
    };
    /**
     * OrganizeRequest
     * @description Organise several documents at once; a field left out changes nothing.
     */
    OrganizeRequest: {
      /** Addtags */
      addTags?: string[];
      /** Addtocollections */
      addToCollections?: string[];
      /** Documentids */
      documentIds: string[];
      /** Documenttype */
      documentType?:
        | (
            | 'novel'
            | 'novella'
            | 'short-story'
            | 'short-story-collection'
            | 'poem'
            | 'poetry-collection'
            | 'memoir'
            | 'biography'
            | 'essay'
            | 'research-paper'
            | 'report'
            | 'personal-document'
            | 'other'
          )
        | null;
      /** Favorite */
      favorite?: boolean | null;
      /** Folderid */
      folderId?: string | null;
      /** Genres */
      genres?:
        | (
            | 'fantasy'
            | 'science-fiction'
            | 'mystery'
            | 'horror'
            | 'historical-fiction'
            | 'romance'
            | 'literary-fiction'
            | 'adventure'
            | 'poetry'
            | 'biography'
            | 'memoir'
            | 'history'
            | 'philosophy'
            | 'science'
            | 'technology'
            | 'childrens'
            | 'other'
          )[]
        | null;
      /** Removefromcollections */
      removeFromCollections?: string[];
      /** Removetags */
      removeTags?: string[];
    };
    /** PageCleanupOut */
    PageCleanupOut: {
      /** Available */
      available: boolean;
      /** Canmatchphrases */
      canMatchPhrases: boolean;
      /** Detectedcount */
      detectedCount: number;
      /** Enabled */
      enabled: boolean;
      /** Matchedcount */
      matchedCount: number;
      /** Phrases */
      phrases: string[];
    };
    /** PageCleanupUpdate */
    PageCleanupUpdate: {
      /** Enabled */
      enabled: boolean;
      /** Phrases */
      phrases: string[];
    };
    /** PairingOut */
    PairingOut: {
      /** Code */
      code: string;
      /** Expiresins */
      expiresInS: number;
    };
    /** PairRequest */
    PairRequest: {
      /** Code */
      code: string;
      /**
       * Name
       * @default Phone or tablet
       */
      name: string;
    };
    /** PasteTextRequest */
    PasteTextRequest: {
      /**
       * Speechmarks
       * @default false
       */
      speechMarks: boolean;
      /** Text */
      text: string;
      /** Title */
      title?: string | null;
    };
    /** PdfPreview */
    PdfPreview: {
      /** Id */
      id: string;
      /** Pagecount */
      pageCount: number;
      /** Pages */
      pages: components['schemas']['PdfPreviewPage'][];
      /** Warnings */
      warnings: string[];
    };
    /**
     * PdfPreviewCommit
     * @description Save the checked page ranges together. A single range uses the original request shape.
     */
    PdfPreviewCommit: {
      /** Additionalranges */
      additionalRanges?: components['schemas']['PdfReviewedRange'][];
      /** Pages */
      pages: string[];
      /** Previewid */
      previewId: string;
    };
    /** PdfPreviewPage */
    PdfPreviewPage: {
      /** Page */
      page: number;
      /** Text */
      text: string;
    };
    /** PdfReviewedRange */
    PdfReviewedRange: {
      /** Pages */
      pages: string[];
      /** Previewid */
      previewId: string;
    };
    /** PortableRequest */
    PortableRequest: {
      /** Origin */
      origin?: 'pre-update' | null;
      /**
       * Scope
       * @enum {string}
       */
      scope: 'essential' | 'complete';
    };
    /** Preferences */
    Preferences: {
      /**
       * Autoscroll
       * @default true
       */
      autoScroll: boolean;
      /**
       * Defaultvoiceid
       * @default kokoro:af_heart
       */
      defaultVoiceId: string;
      /**
       * Exportformat
       * @default mp3
       * @enum {string}
       */
      exportFormat: 'wav' | 'mp3';
      /**
       * Pace
       * @default 1
       */
      pace: number;
      /**
       * Playbackrate
       * @default 1
       */
      playbackRate: number;
      /**
       * Skipseconds
       * @default 15
       */
      skipSeconds: number;
    };
    /** PresetApplyRequest */
    PresetApplyRequest: {
      /** Components */
      components: ('narrator' | 'characters' | 'speakers' | 'effects' | 'music')[];
    };
    /** PresetCharacterOut */
    PresetCharacterOut: {
      /** Description */
      description: string | null;
      /** Id */
      id: string;
      /** Lines */
      lines: number;
      /** Name */
      name: string;
      voice: components['schemas']['PresetVoiceOut'];
    };
    /** PresetComponentOut */
    PresetComponentOut: {
      /** Applied */
      applied: boolean;
      /** Available */
      available: boolean;
      /**
       * Name
       * @enum {string}
       */
      name: 'narrator' | 'characters' | 'speakers' | 'effects' | 'music';
      /** Note */
      note: string;
    };
    /** PresetMusicOut */
    PresetMusicOut: {
      /** Note */
      note: string | null;
      /** Trackid */
      trackId: string;
      /** Volume */
      volume: number;
    };
    /** PresetVoiceOut */
    PresetVoiceOut: {
      /** Chosen */
      chosen: string | null;
      /** Preferred */
      preferred: string;
    };
    /** PreviewRequest */
    PreviewRequest: {
      /**
       * Pace
       * @default 1
       */
      pace: number;
      /**
       * Take
       * @default 0
       */
      take: number;
      /** Text */
      text?: string | null;
    };
    /**
     * PreviousTakeOut
     * @description The take a new recording of the same passage replaced, kept to compare with it and restore.
     */
    PreviousTakeOut: {
      /** Createdat */
      createdAt: string;
      /** Durations */
      durationS: number;
      quality: components['schemas']['QualityReport'];
    };
    /** ProfileUpdate */
    ProfileUpdate: {
      /** Delivery */
      delivery?: ('steady' | 'natural' | 'expressive') | null;
      /** Finetunestrength */
      fineTuneStrength?: number | null;
      /** Name */
      name?: string | null;
    };
    /** ProgressUpdate */
    ProgressUpdate: {
      /** Segmentindex */
      segmentIndex: number;
      /** Voiceid */
      voiceId?: string | null;
    };
    /**
     * PronunciationDictionary
     * @description Portable rules for all documents. No document metadata, IDs, or timestamps.
     */
    PronunciationDictionary: {
      /**
       * Format
       * @constant
       */
      format: 'ttsnative-pronunciation-dictionary';
      /** Rules */
      rules: components['schemas']['PronunciationRule'][];
      /**
       * Version
       * @enum {integer}
       */
      version: 1 | 2;
    };
    /** PronunciationIn */
    PronunciationIn: {
      /** Documentid */
      documentId?: string | null;
      /** Ipa */
      ipa?: string | null;
      /**
       * Matchcase
       * @default false
       */
      matchCase: boolean;
      /** Sayas */
      sayAs: string;
      /** Word */
      word: string;
    };
    /** PronunciationOut */
    PronunciationOut: {
      /** Createdat */
      createdAt: string;
      /** Documentid */
      documentId?: string | null;
      /** Documenttitle */
      documentTitle?: string | null;
      /** Id */
      id: string;
      /** Ipa */
      ipa?: string | null;
      /**
       * Matchcase
       * @default false
       */
      matchCase: boolean;
      /** Sayas */
      sayAs: string;
      /** Word */
      word: string;
    };
    /** PronunciationPreviewIn */
    PronunciationPreviewIn: {
      /** Ipa */
      ipa?: string | null;
      /**
       * Pace
       * @default 1
       */
      pace: number;
      /**
       * Respelling
       * @default false
       */
      respelling: boolean;
      /** Text */
      text: string;
      /** Voiceid */
      voiceId: string;
    };
    /** PronunciationPreviewOut */
    PronunciationPreviewOut: {
      /** Audiourl */
      audioUrl: string;
      /** Durations */
      durationS: number;
    };
    /** PronunciationRule */
    PronunciationRule: {
      /** Ipa */
      ipa?: string | null;
      /**
       * Matchcase
       * @default false
       */
      matchCase: boolean;
      /** Sayas */
      sayAs: string;
      /** Word */
      word: string;
    };
    /** ProtectionSettings */
    ProtectionSettings: {
      /** Directory */
      directory?: string | null;
      /**
       * Enabled
       * @default true
       */
      enabled: boolean;
    };
    /** ProtectionStatus */
    ProtectionStatus: {
      /** Canchoosedirectory */
      canChooseDirectory: boolean;
      /** Directory */
      directory: string | null;
      /** Enabled */
      enabled: boolean;
      /** Error */
      error: string | null;
      /** Manuscripts */
      manuscripts: components['schemas']['BookProtection'][];
    };
    /** QualityIssue */
    QualityIssue: {
      /** Code */
      code: string;
      /** Message */
      message: string;
      /**
       * Severity
       * @enum {string}
       */
      severity: 'error' | 'warning';
    };
    /** QualityReport */
    QualityReport: {
      /** Background */
      background?: string[] | null;
      /** Bodydb */
      bodyDb?: number | null;
      /** Brightnessdb */
      brightnessDb?: number | null;
      /** Clippingratio */
      clippingRatio: number;
      /** Coverage */
      coverage?: number | null;
      /** Durations */
      durationS: number;
      /** Issues */
      issues: components['schemas']['QualityIssue'][];
      /** Noisedbfs */
      noiseDbfs?: number | null;
      /** Ok */
      ok: boolean;
      /** Pauseratio */
      pauseRatio: number;
      /** Peakdbfs */
      peakDbfs: number;
      /** Rmsdbfs */
      rmsDbfs: number;
      /** Snrdb */
      snrDb: number;
      /** Speechs */
      speechS: number;
      /** Syllablesexpected */
      syllablesExpected?: number | null;
      /** Syllablesheard */
      syllablesHeard?: number | null;
    };
    /** QuoteTarget */
    QuoteTarget: {
      /** End */
      end: number;
      /** Start */
      start: number;
      /** Text */
      text: string;
    };
    /** ReadClaim */
    ReadClaim: {
      /** Acktoken */
      ackToken: string;
      /**
       * Autoplay
       * @default true
       */
      autoplay: boolean;
      /** Documentid */
      documentId: string;
      /**
       * Pace
       * @default 1
       */
      pace: number;
      /** Requestid */
      requestId: string;
      /** Voiceid */
      voiceId: string;
    };
    /** ReadCreated */
    ReadCreated: {
      /** Requestid */
      requestId: string;
      /**
       * Status
       * @default pending
       * @constant
       */
      status: 'pending';
      /** Ticket */
      ticket: string;
    };
    /** ReadingPresetOut */
    ReadingPresetOut: {
      /** Appliedat */
      appliedAt: string | null;
      /** Appliedversion */
      appliedVersion: number | null;
      /** Characters */
      characters: components['schemas']['PresetCharacterOut'][];
      /** Components */
      components: components['schemas']['PresetComponentOut'][];
      /** Editionmatches */
      editionMatches: boolean;
      /** Effects */
      effects: number;
      /** Effectsplaced */
      effectsPlaced: number;
      music: components['schemas']['PresetMusicOut'] | null;
      narrator: components['schemas']['PresetVoiceOut'] | null;
      /** Presetid */
      presetId: string;
      /** Presetversion */
      presetVersion: number;
      /** Speakersresolved */
      speakersResolved: number;
      /** Speakersunresolved */
      speakersUnresolved: number;
      /** Summary */
      summary: string;
      /** Title */
      title: string;
      /** Workid */
      workId: string;
    };
    /** ReadingProgress */
    ReadingProgress: {
      /** Percent */
      percent: number;
      /** Segmentindex */
      segmentIndex: number;
      /** Updatedat */
      updatedAt: string;
      /** Voiceid */
      voiceId: string | null;
    };
    /** ReadProgress */
    ReadProgress: {
      /** Errorcode */
      errorCode?: string | null;
      /**
       * Status
       * @enum {string}
       */
      status: 'pending' | 'opened' | 'playing' | 'user_action_required' | 'failed';
    };
    /** ReadRequest */
    ReadRequest: {
      /**
       * Autoplay
       * @default true
       */
      autoplay: boolean;
      /** Documentid */
      documentId: string;
      /**
       * Pace
       * @default 1
       */
      pace: number;
      /** Voiceid */
      voiceId: string;
    };
    /**
     * RecordingCheck
     * @description A recording's quality checks and the cleanup suggested for it (None when it needs none).
     */
    RecordingCheck: {
      report: components['schemas']['QualityReport'];
      suggested: components['schemas']['Cleanup'] | null;
    };
    /** RecoveredCopy */
    RecoveredCopy: {
      /** Directory */
      directory: string;
    };
    /** RemoveDialogueTag */
    RemoveDialogueTag: {
      /**
       * @description discriminator enum property added by openapi-typescript
       * @enum {string}
       */
      action: 'remove';
      /** Tag */
      tag: string;
    };
    /** RemoveStorageItem */
    RemoveStorageItem: {
      /**
       * Category
       * @enum {string}
       */
      category: 'exports' | 'temporary';
      /** Itemid */
      itemId: string;
    };
    /** ReplaceDialogueTag */
    ReplaceDialogueTag: {
      /**
       * @description discriminator enum property added by openapi-typescript
       * @enum {string}
       */
      action: 'replace';
      /** Tag */
      tag: string;
      /** Tags */
      tags: string[];
    };
    /** ResetPreferences */
    ResetPreferences: {
      /**
       * Scope
       * @enum {string}
       */
      scope: 'playback' | 'reading' | 'voice';
    };
    /** RestoreManuscriptRevision */
    RestoreManuscriptRevision: {
      /** Expectedrevision */
      expectedRevision: number;
    };
    /** RestoreRequest */
    RestoreRequest: {
      /** Editid */
      editId?: number | null;
      /** Expectedversion */
      expectedVersion: number;
      /** Sectionindex */
      sectionIndex?: number | null;
    };
    /** ReviewIn */
    ReviewIn: {
      /** Accept */
      accept?: string[];
      /** Dismiss */
      dismiss?: string[];
    };
    /** SaveCandidate */
    SaveCandidate: {
      /** Candidateid */
      candidateId: string;
      /** Name */
      name: string;
    };
    /** SavedAssistantChat */
    SavedAssistantChat: {
      /** Id */
      id?: string | null;
      /** Turns */
      turns?: components['schemas']['SavedAssistantTurn'][];
    };
    /** SavedAssistantTurn */
    SavedAssistantTurn: {
      /** Content */
      content: string;
      /**
       * Role
       * @enum {string}
       */
      role: 'user' | 'assistant';
    };
    /** SaveLocalAssistantConfig */
    SaveLocalAssistantConfig: {
      /**
       * Allowappactions
       * @default false
       */
      allowAppActions: boolean;
      /** Customrevision */
      customRevision?: string | null;
      /**
       * Enabled
       * @default false
       */
      enabled: boolean;
      /**
       * Rememberchat
       * @default false
       */
      rememberChat: boolean;
      /** Selectedmodel */
      selectedModel?: string | null;
      /**
       * Selectedprovider
       * @default ollama
       * @enum {string}
       */
      selectedProvider: 'ollama' | 'llama-cpp' | 'custom';
      /**
       * Showlauncher
       * @default true
       */
      showLauncher: boolean;
    };
    /** SearchResults */
    SearchResults: {
      /** Hits */
      hits: components['schemas']['ltts__documents__schemas__SearchHit'][];
      /** Query */
      query: string;
      /** Total */
      total: number;
    };
    /** SectionAnalysis */
    SectionAnalysis: {
      /** Analysedat */
      analysedAt: string;
      /** Detector */
      detector: string;
      /** Intensity */
      intensity: string;
      /** Sectionindex */
      sectionIndex: number;
      /** Sentences */
      sentences: number;
      /** Suggested */
      suggested: number;
    };
    /** SectionCharacterOut */
    SectionCharacterOut: {
      /** Indexes */
      indexes: number[];
      /** Name */
      name: string;
      /** Voiceid */
      voiceId: string | null;
    };
    /** SectionContent */
    SectionContent: {
      /** Sectionindex */
      sectionIndex: number;
      /** Segments */
      segments: components['schemas']['SegmentOut'][];
    };
    /** SectionOut */
    SectionOut: {
      /** Index */
      index: number;
      /** Page */
      page?: number | null;
      /** Segmentcount */
      segmentCount: number;
      /** Startsegment */
      startSegment: number;
      /** Title */
      title: string;
    };
    /**
     * SectionUpdate
     * @description A reader's correction to a section: a new title, and/or the sentence it should start at.
     */
    SectionUpdate: {
      /** Startsegment */
      startSegment?: number | null;
      /** Title */
      title?: string | null;
    };
    /** SegmentOut */
    SegmentOut: {
      /**
       * Boundary
       * @enum {string}
       */
      boundary: 'sentence' | 'line' | 'paragraph' | 'section';
      /** Indentation */
      indentation?: ('indent' | 'no-indent') | null;
      /** Index */
      index: number;
      /**
       * Kind
       * @enum {string}
       */
      kind: 'heading' | 'paragraph';
      /** Paragraphindex */
      paragraphIndex: number;
      /** Sectionindex */
      sectionIndex: number;
      /** Text */
      text: string;
    };
    /** SegmentStyleOut */
    SegmentStyleOut: {
      /** Effect */
      effect?:
        | (
            | 'loudspeaker'
            | 'telephone'
            | 'radio'
            | 'hall'
            | 'distant'
            | 'robot'
            | 'quiet'
            | 'memory'
          )
        | null;
      /** Index */
      index: number;
      /** Pausems */
      pauseMs?: number | null;
      /** Skip */
      skip?: ('header' | 'footer' | 'page_number' | 'footnote_text' | 'manual') | null;
      /** Sound */
      sound?:
        | (
            | 'laugh'
            | 'chuckle'
            | 'sigh'
            | 'gasp'
            | 'cough'
            | 'clear throat'
            | 'sniff'
            | 'groan'
            | 'shush'
          )
        | null;
      /** Style */
      style?: ('narration' | 'question' | 'lively' | 'dialogue' | 'calm') | null;
      /** Take */
      take?: number | null;
      /** Voiceid */
      voiceId?: string | null;
    };
    /**
     * SegmentStyleUpdate
     * @description Set the given fields on the given sentences; a field sent as null clears it, one left out is kept.
     */
    SegmentStyleUpdate: {
      /** Effect */
      effect?:
        | (
            | 'loudspeaker'
            | 'telephone'
            | 'radio'
            | 'hall'
            | 'distant'
            | 'robot'
            | 'quiet'
            | 'memory'
          )
        | null;
      /** Indexes */
      indexes: number[];
      /** Pausems */
      pauseMs?: number | null;
      /** Skip */
      skip?: boolean | null;
      /** Sound */
      sound?:
        | (
            | 'laugh'
            | 'chuckle'
            | 'sigh'
            | 'gasp'
            | 'cough'
            | 'clear throat'
            | 'sniff'
            | 'groan'
            | 'shush'
          )
        | null;
      /** Style */
      style?: ('narration' | 'question' | 'lively' | 'dialogue' | 'calm') | null;
      /** Take */
      take?: number | null;
      /** Voiceid */
      voiceId?: string | null;
    };
    /** SentenceTakeOut */
    SentenceTakeOut: {
      /** Audiourl */
      audioUrl: string;
      /** Durations */
      durationS: number;
      /** Take */
      take: number;
    };
    /** SessionCreate */
    SessionCreate: {
      cleanup?: components['schemas']['Cleanup'] | null;
    };
    /** SetupComponents */
    SetupComponents: {
      /** Selected */
      selected: ('piper' | 'chatterbox' | 'qwen-designer' | 'kokoro-cuda' | 'local-assistant')[];
    };
    /**
     * ShelfFacets
     * @description How a document is organised, carried by every library summary.
     */
    ShelfFacets: {
      /**
       * Collectionids
       * @default []
       */
      collectionIds: string[];
      /** Documenttype */
      documentType?:
        | (
            | 'novel'
            | 'novella'
            | 'short-story'
            | 'short-story-collection'
            | 'poem'
            | 'poetry-collection'
            | 'memoir'
            | 'biography'
            | 'essay'
            | 'research-paper'
            | 'report'
            | 'personal-document'
            | 'other'
          )
        | null;
      /**
       * Favorite
       * @default false
       */
      favorite: boolean;
      /** Folderid */
      folderId?: string | null;
      /**
       * Genres
       * @default []
       */
      genres: (
        | 'fantasy'
        | 'science-fiction'
        | 'mystery'
        | 'horror'
        | 'historical-fiction'
        | 'romance'
        | 'literary-fiction'
        | 'adventure'
        | 'poetry'
        | 'biography'
        | 'memoir'
        | 'history'
        | 'philosophy'
        | 'science'
        | 'technology'
        | 'childrens'
        | 'other'
      )[];
      /**
       * Tags
       * @default []
       */
      tags: string[];
    };
    /**
     * ShelfUpdate
     * @description Set the given fields on one document; a field left out is kept, ``folder_id`` null means no folder.
     */
    ShelfUpdate: {
      /** Documenttype */
      documentType?:
        | (
            | 'novel'
            | 'novella'
            | 'short-story'
            | 'short-story-collection'
            | 'poem'
            | 'poetry-collection'
            | 'memoir'
            | 'biography'
            | 'essay'
            | 'research-paper'
            | 'report'
            | 'personal-document'
            | 'other'
          )
        | null;
      /** Favorite */
      favorite?: boolean | null;
      /** Folderid */
      folderId?: string | null;
      /** Genres */
      genres?:
        | (
            | 'fantasy'
            | 'science-fiction'
            | 'mystery'
            | 'horror'
            | 'historical-fiction'
            | 'romance'
            | 'literary-fiction'
            | 'adventure'
            | 'poetry'
            | 'biography'
            | 'memoir'
            | 'history'
            | 'philosophy'
            | 'science'
            | 'technology'
            | 'childrens'
            | 'other'
          )[]
        | null;
      /** Tags */
      tags?: string[] | null;
    };
    /** SimpleTtsText */
    SimpleTtsText: {
      /** Text */
      text: string;
    };
    /** SnapshotInfo */
    SnapshotInfo: {
      /** Author */
      author: string;
      /** Backedupat */
      backedUpAt?: string | null;
      /** Bytes */
      bytes?: number | null;
      /** Chaptercount */
      chapterCount?: number | null;
      /**
       * Compatible
       * @default false
       */
      compatible: boolean;
      /** Id */
      id: string;
      /**
       * Manual
       * @default false
       */
      manual: boolean;
      /** Manuscriptid */
      manuscriptId: string;
      /** Revision */
      revision?: number | null;
      /** Savedat */
      savedAt?: string | null;
      /** Title */
      title: string;
      /** Wordcount */
      wordCount?: number | null;
    };
    /** SoundOut */
    SoundOut: {
      /** Attribution */
      attribution?: string | null;
      /** Bytes */
      bytes: number;
      /**
       * Category
       * @enum {string}
       */
      category:
        | 'weather'
        | 'nature'
        | 'animals'
        | 'doors'
        | 'footsteps'
        | 'household'
        | 'fantasy'
        | 'impacts'
        | 'vehicles'
        | 'ambience'
        | 'mechanical';
      /** Description */
      description: string;
      /** Durationseconds */
      durationSeconds: number;
      /** Events */
      events: string[];
      /**
       * Experimental
       * @default false
       */
      experimental: boolean;
      /** File */
      file: string;
      /** Gain */
      gain: number;
      /** Id */
      id: string;
      /** Keywords */
      keywords: string[];
      licence: components['schemas']['Licence'];
      /** Loop */
      loop: boolean;
      /** Name */
      name: string;
      /** Qualitynote */
      qualityNote?: string | null;
      /** Sha256 */
      sha256: string;
      /** Source */
      source: string;
    };
    /**
     * SoundPart
     * @description One vowel, with the stress it carries, or the consonants up to the next vowel or word.
     */
    SoundPart: {
      /** Ipa */
      ipa: string;
      /** Spelling */
      spelling: string;
      /**
       * Stress
       * @description ˈ main stress, ˌ lighter stress, or nothing
       * @default
       */
      stress: string;
      /** Vowel */
      vowel: boolean;
    };
    /**
     * SoundsIn
     * @description A spelling to start from ("dove"), or IPA. A spelling written as "/doʊv/" is read as IPA.
     */
    SoundsIn: {
      /** Ipa */
      ipa?: string | null;
      /**
       * Text
       * @default
       */
      text: string;
    };
    /** SoundsOut */
    SoundsOut: {
      /** Ipa */
      ipa: string;
      /** Parts */
      parts: components['schemas']['SoundPart'][];
      /** Spellings */
      spellings: string[];
      /** Vowels */
      vowels: components['schemas']['VowelChoice'][];
    };
    /** SpeechApiActivity */
    SpeechApiActivity: {
      /** Active */
      active: boolean;
      /** Enabled */
      enabled: boolean;
    };
    /** SpeechApiSettingsIn */
    SpeechApiSettingsIn: {
      /** Allowedvoices */
      allowedVoices?: string[];
      /**
       * Allownetwork
       * @default false
       */
      allowNetwork: boolean;
      /** Enabled */
      enabled: boolean;
    };
    /** SpeechApiStatus */
    SpeechApiStatus: {
      /** Allowedvoices */
      allowedVoices: string[];
      /** Allownetwork */
      allowNetwork: boolean;
      /** Enabled */
      enabled: boolean;
      /** Hastoken */
      hasToken: boolean;
      /** Lastusedport */
      lastUsedPort: number | null;
      /** Maxinputchars */
      maxInputChars: number;
      /** Networkmode */
      networkMode: boolean;
      /** Port */
      port: number | null;
      /** Requestsperminute */
      requestsPerMinute: number;
      /** Tokencreatedat */
      tokenCreatedAt: string | null;
      usage: components['schemas']['SpeechApiUsage'];
    };
    /**
     * SpeechApiToken
     * @description A new token: the only time it is ever sent.
     */
    SpeechApiToken: {
      /** Createdat */
      createdAt: string;
      /** Token */
      token: string;
    };
    /** SpeechApiUsage */
    SpeechApiUsage: {
      /** Active */
      active: boolean;
      /** Inprogress */
      inProgress: boolean;
      /** Lastusedat */
      lastUsedAt: string | null;
      /** Lastvoiceid */
      lastVoiceId: string | null;
      /** Requests */
      requests: number;
    };
    /** StorageCategory */
    StorageCategory: {
      /** Bytes */
      bytes: number;
      category: components['schemas']['Category'];
      /** Count */
      count: number;
    };
    /** StorageInfo */
    StorageInfo: {
      /** Audiocachebytes */
      audioCacheBytes: number;
      /** Audiocachelimitbytes */
      audioCacheLimitBytes: number;
      /** Databasebytes */
      databaseBytes: number;
      /** Datadir */
      dataDir: string;
      /** Exportsbytes */
      exportsBytes: number;
      /** Freebytes */
      freeBytes: number;
      /** Modelsbytes */
      modelsBytes: number;
      /** Totalbytes */
      totalBytes: number;
      /** Voicesbytes */
      voicesBytes: number;
    };
    /** StorageItem */
    StorageItem: {
      /** Bundledworkid */
      bundledWorkId?: string | null;
      /** Bytes */
      bytes: number;
      /** Id */
      id: string;
      /** Name */
      name: string;
      /**
       * Removable
       * @default false
       */
      removable: boolean;
      /** Touched */
      touched: string | null;
    };
    /** StorageOverview */
    StorageOverview: {
      /** Cachelimitbytes */
      cacheLimitBytes: number;
      /** Categories */
      categories: components['schemas']['StorageCategory'][];
      /** Datadir */
      dataDir: string;
      /** Freebytes */
      freeBytes: number;
      /** Recommendedbytes */
      recommendedBytes: number;
      /** Unreadable */
      unreadable: number;
    };
    /** StoragePage */
    StoragePage: {
      /** Items */
      items: components['schemas']['StorageItem'][];
      /** Total */
      total: number;
    };
    /**
     * StyleCoverage
     * @description How many clean takes can teach one speaking style (narration, question, lively, dialogue, calm).
     */
    StyleCoverage: {
      /**
       * Needed
       * @default 3
       */
      needed: number;
      /** Style */
      style: string;
      /** Takes */
      takes: number;
    };
    /** SystemInfo */
    SystemInfo: {
      /** Cpucores */
      cpuCores: number;
      /** Cpumodel */
      cpuModel?: string | null;
      /** Gpus */
      gpus: components['schemas']['GpuInfo'][];
      /** Lanmode */
      lanMode: boolean;
      /** Limits */
      limits: {
        [key: string]: number;
      };
      /** Machine */
      machine: string;
      /** Memoryavailablebytes */
      memoryAvailableBytes: number;
      /** Memorytotalbytes */
      memoryTotalBytes: number;
      /** Networkexposed */
      networkExposed: boolean;
      /** Onnxproviders */
      onnxProviders: string[];
      /** Platform */
      platform: string;
      /** Python */
      python: string;
      storage: components['schemas']['StorageInfo'];
      /**
       * Telemetry
       * @default false
       */
      telemetry: boolean;
      /** Version */
      version: string;
    };
    Tag: string;
    /** TagOut */
    TagOut: {
      /** Count */
      count: number;
      /** Tag */
      tag: string;
    };
    /** TakeOut */
    TakeOut: {
      /** Createdat */
      createdAt: string;
      /** Durations */
      durationS: number;
      /** Number */
      number: number;
      previous?: components['schemas']['PreviousTakeOut'] | null;
      /** Promptid */
      promptId: string | null;
      quality: components['schemas']['QualityReport'];
      /**
       * Source
       * @enum {string}
       */
      source: 'recording' | 'import';
    };
    /** TakeRequest */
    TakeRequest: {
      /**
       * Pace
       * @default 1
       */
      pace: number;
      /** Take */
      take?: number | null;
      /** Voiceid */
      voiceId: string;
    };
    /** ThisDevice */
    ThisDevice: {
      /** Name */
      name?: string | null;
      /** Paired */
      paired: boolean;
      /** Reason */
      reason?: ('expired' | 'address_changed') | null;
    };
    /** Transcript */
    Transcript: {
      /** Text */
      text: string;
    };
    /**
     * TuningCandidate
     * @description A finished fine-tune waiting for the owner to compare it with the voice as it is, and keep it or not.
     */
    TuningCandidate: {
      /** Bestepoch */
      bestEpoch: number;
      /** Createdat */
      createdAt: string;
      /** Epochs */
      epochs: number;
      /** Gain */
      gain: number;
      /** Lossafter */
      lossAfter: number;
      /** Lossbefore */
      lossBefore: number;
      /** Similarityafter */
      similarityAfter: number;
      /** Similaritybefore */
      similarityBefore: number;
      /** Texts */
      texts: string[];
    };
    /** ValidationError */
    ValidationError: {
      /** Context */
      ctx?: Record<string, never>;
      /** Input */
      input?: unknown;
      /** Location */
      loc: (string | number)[];
      /** Message */
      msg: string;
      /** Error Type */
      type: string;
    };
    /** VerifyAssistantModel */
    VerifyAssistantModel: {
      /**
       * Confirm
       * @constant
       */
      confirm: true;
      /** Customrevision */
      customRevision?: string | null;
      /** Model */
      model: string;
      /**
       * Provider
       * @default ollama
       * @enum {string}
       */
      provider: 'ollama' | 'llama-cpp' | 'custom';
    };
    /** VoiceInfo */
    VoiceInfo: {
      /**
       * Attribution
       * @default
       */
      attribution: string;
      /**
       * Available
       * @default true
       */
      available: boolean;
      /**
       * Category
       * @enum {string}
       */
      category: 'built-in' | 'custom';
      /**
       * Credit
       * @default
       */
      credit: string;
      /**
       * Description
       * @default
       */
      description: string;
      /** Engineid */
      engineId: string;
      /**
       * Gender
       * @enum {string}
       */
      gender: 'female' | 'male' | 'unspecified';
      /** Id */
      id: string;
      /** Language */
      language: string;
      /** Languagecode */
      languageCode: string;
      /** Name */
      name: string;
      /** Qualitygrade */
      qualityGrade?: string | null;
    };
    /**
     * VoicePreview
     * @description What a voice file holds, shown before it is imported (nothing is saved to show it).
     */
    VoicePreview: {
      /** Appversion */
      appVersion: string | null;
      /** Consentedat */
      consentedAt: string;
      /** Consentstatement */
      consentStatement: string;
      /** Createdat */
      createdAt: string | null;
      /** Creator */
      creator: string | null;
      /**
       * Delivery
       * @enum {string}
       */
      delivery: 'steady' | 'natural' | 'expressive';
      /** Description */
      description: string | null;
      /** Durations */
      durationS: number;
      /** Exportedat */
      exportedAt: string;
      /** Formatversion */
      formatVersion: number;
      /**
       * Humanvoice
       * @default true
       */
      humanVoice: boolean;
      /**
       * Kind
       * @enum {string}
       */
      kind: 'quick' | 'studio';
      /** Name */
      name: string;
      /** Sizebytes */
      sizeBytes: number;
      /** Styles */
      styles: string[];
    };
    /** VoiceProfileOut */
    VoiceProfileOut: {
      /**
       * Canrefine
       * @default false
       */
      canRefine: boolean;
      /**
       * Cantune
       * @default false
       */
      canTune: boolean;
      /** Consentedat */
      consentedAt: string | null;
      /** Createdat */
      createdAt: string;
      /**
       * Delivery
       * @default natural
       * @enum {string}
       */
      delivery: 'steady' | 'natural' | 'expressive';
      /** Durations */
      durationS: number;
      /** Engineid */
      engineId: string;
      /**
       * Finetuned
       * @default false
       */
      fineTuned: boolean;
      /**
       * Finetunestrength
       * @default 100
       */
      fineTuneStrength: number;
      /**
       * Haspreviousstyles
       * @default false
       */
      hasPreviousStyles: boolean;
      /** Id */
      id: string;
      /**
       * Kind
       * @default quick
       * @enum {string}
       */
      kind: 'quick' | 'studio' | 'designed';
      /** Name */
      name: string;
      quality: components['schemas']['QualityReport'];
      /** Samplerate */
      sampleRate: number;
      /** Source */
      source: string;
      /**
       * Stores
       * @default A trimmed copy of your reference recording (WAV). No model is trained or uploaded.
       */
      stores: string;
      /** Styles */
      styles?: string[];
      tuning?: components['schemas']['TuningCandidate'] | null;
      /** Voiceid */
      voiceId: string;
    };
    /** VoiceSessionOut */
    VoiceSessionOut: {
      /** Advice */
      advice: ('noisy_takes' | 'no_sound_take') | null;
      /** Buildjobid */
      buildJobId: string | null;
      /** Canbuild */
      canBuild: boolean;
      /** Candidates */
      candidates: components['schemas']['CandidateOut'][];
      cleanup: components['schemas']['Cleanup'] | null;
      /** Complete */
      complete: boolean;
      /** Createdat */
      createdAt: string;
      /** Id */
      id: string;
      /** Minimumspeechs */
      minimumSpeechS: number;
      /** Requiredspeechs */
      requiredSpeechS: number;
      /** Styles */
      styles: components['schemas']['StyleCoverage'][];
      /** Suggested */
      suggested: string[];
      /** Takes */
      takes: components['schemas']['TakeOut'][];
      /**
       * Tier
       * @enum {string}
       */
      tier: 'starting' | 'foundation' | 'developing' | 'complete';
      /** Updatedat */
      updatedAt: string;
      /** Usablespeechs */
      usableSpeechS: number;
    };
    /** VowelChoice */
    VowelChoice: {
      /** Example */
      example: string;
      /** Ipa */
      ipa: string;
      /** Spelling */
      spelling: string;
    };
    /** WebPageRequest */
    WebPageRequest: {
      /** Url */
      url: string;
    };
    /**
     * WorkOut
     * @description A bundled work as Explore shows it, with where it stands in this library.
     */
    WorkOut: {
      /** Authors */
      authors: string[];
      /** Bundled */
      bundled: boolean;
      /** Chaptercount */
      chapterCount: number;
      /** Contentnotes */
      contentNotes: string[];
      /** Covernote */
      coverNote: string | null;
      /** Description */
      description: string | null;
      /** Documentid */
      documentId: string | null;
      /**
       * Documenttype
       * @enum {string}
       */
      documentType:
        | 'novel'
        | 'novella'
        | 'short-story'
        | 'short-story-collection'
        | 'poem'
        | 'poetry-collection'
        | 'memoir'
        | 'biography'
        | 'essay'
        | 'research-paper'
        | 'report'
        | 'personal-document'
        | 'other';
      /**
       * Downloaded
       * @default false
       */
      downloaded: boolean;
      /** Downloadedbytes */
      downloadedBytes: number;
      /**
       * Downloadrequired
       * @default false
       */
      downloadRequired: boolean;
      /** Editionsource */
      editionSource: string;
      /** Editionsourceurl */
      editionSourceUrl: string;
      /** Estimatedseconds */
      estimatedSeconds: number;
      featured: components['schemas']['Featured'] | null;
      /** Filebytes */
      fileBytes: number;
      /** Firstpublished */
      firstPublished: number;
      /** Genres */
      genres: (
        | 'fantasy'
        | 'science-fiction'
        | 'mystery'
        | 'horror'
        | 'historical-fiction'
        | 'romance'
        | 'literary-fiction'
        | 'adventure'
        | 'poetry'
        | 'biography'
        | 'memoir'
        | 'history'
        | 'philosophy'
        | 'science'
        | 'technology'
        | 'childrens'
        | 'other'
      )[];
      /** Hascover */
      hasCover: boolean;
      /** Hidden */
      hidden: boolean;
      /** Librarybytes */
      libraryBytes: number;
      /** Rightscaveat */
      rightsCaveat: string | null;
      /** Rightsscope */
      rightsScope: string;
      /** Sorttitle */
      sortTitle: string;
      /** Title */
      title: string;
      /** Wordcount */
      wordCount: number;
      /** Workid */
      workId: string;
    };
  };
  responses: never;
  parameters: never;
  requestBodies: never;
  headers: never;
  pathItems: never;
};
export type $defs = Record<string, never>;
export interface operations {
  acknowledge_api_agent_reader_ack_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['Acknowledge'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReadProgress'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  claim_api_agent_reader_claim_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ClaimRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReadClaim'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  inspect_document_api_agent_v1_document_details__document_id__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentDetail'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  upload_api_agent_v1_documents_upload_post: {
    parameters: {
      query: {
        filename: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentDetail'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  start_export_api_agent_v1_exports_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['AgentExportRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_export_api_agent_v1_exports__job_id__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ExportOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  cancel_export_api_agent_v1_exports__job_id__cancel_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  download_export_api_agent_v1_exports__job_id__download_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': unknown;
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  pause_export_api_agent_v1_exports__job_id__pause_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  resume_export_api_agent_v1_exports__job_id__resume_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  navigation_api_agent_v1_navigation_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['NavigationRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['NavigationTarget'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  read_request_api_agent_v1_read_requests_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ReadRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReadCreated'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  read_progress_api_agent_v1_read_requests__request_id__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        request_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReadProgress'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  status_api_agent_v1_status_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            [key: string]: unknown;
          };
        };
      };
    };
  };
  list_voices_api_agent_v1_voices_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceInfo'][];
        };
      };
    };
  };
  cached_audio_api_audio__key__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        key: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_presets_api_cast_presets_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CastPresetOut'][];
        };
      };
    };
  };
  delete_preset_api_cast_presets__preset_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        preset_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  dictation_status_api_dictation_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DictationStatus'];
        };
      };
    };
  };
  install_dictation_api_dictation_install_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DictationStatus'];
        };
      };
    };
  };
  transcribe_api_dictation_transcribe_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Transcript'];
        };
      };
    };
  };
  discover_api_discovery_search_get: {
    parameters: {
      query: {
        limit?: number;
        q: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DiscoveryResults'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_documents_api_documents_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentSummary'][];
        };
      };
    };
  };
  get_document_api_documents__document_id__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentDetail'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_document_api_documents__document_id__delete: {
    parameters: {
      query?: {
        removeDownload?: boolean;
      };
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_bookmarks_api_documents__document_id__bookmarks_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['BookmarkOut'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  add_bookmark_api_documents__document_id__bookmarks_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['BookmarkIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['BookmarkOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_bookmark_api_documents__document_id__bookmarks__bookmark_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        bookmark_id: string;
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_bookmark_api_documents__document_id__bookmarks__bookmark_id__patch: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        bookmark_id: string;
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['NoteUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['BookmarkOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_cast_api_documents__document_id__cast_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CastUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentStylesOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  save_preset_api_documents__document_id__cast_presets_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CastPresetIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CastPresetOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  apply_preset_api_documents__document_id__cast_presets__preset_id__apply_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
        preset_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CharacterOut'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  review_cast_api_documents__document_id__cast_review_get: {
    parameters: {
      query?: {
        index?: number | null;
        offset?: number;
        q?: string;
        section?: number | null;
        unassigned?: boolean;
      };
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CastReviewPage'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  correct_speaker_api_documents__document_id__cast_review__index__put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
        index: number;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CastLineUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_characters_api_documents__document_id__characters_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CharacterOut'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  assign_character_api_documents__document_id__characters_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CharacterAssignment'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CharacterOut'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  set_character_aliases_api_documents__document_id__characters_aliases_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CharacterAliasesUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CharacterOut'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_cleanup_api_documents__document_id__cleanup_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CleanupOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  apply_cleanup_api_documents__document_id__cleanup_apply_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CleanupOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  undo_cleanup_api_documents__document_id__cleanup_undo_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CleanupOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_comments_api_documents__document_id__comments_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CommentOut'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  add_comment_api_documents__document_id__comments_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CommentIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CommentOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  remove_comment_api_documents__document_id__comments__comment_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        comment_id: string;
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  change_comment_api_documents__document_id__comments__comment_id__patch: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        comment_id: string;
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CommentText'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CommentOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_cover_api_documents__document_id__cover_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  upload_cover_api_documents__document_id__cover_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DetailsOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_cover_api_documents__document_id__cover_delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_details_api_documents__document_id__details_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DetailsOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_details_api_documents__document_id__details_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['DetailsIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DetailsOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  download_document_api_documents__document_id__document_export_get: {
    parameters: {
      query?: {
        format?: 'source' | 'docx' | 'txt' | 'md' | 'html';
        includeComments?: boolean;
        /** @description Prepare HTML for printing without recording a download. */
        preview?: boolean;
        version?: number | null;
      };
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_editor_api_documents__document_id__editor_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EditorState'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  save_edit_api_documents__document_id__edits_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['EditRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EditorState'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  restore_edit_api_documents__document_id__edits_restore_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['RestoreRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EditorState'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  ignored_text_api_documents__document_id__ignored_text_get: {
    parameters: {
      query: {
        sectionIndex: number;
      };
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['IgnoredTextOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_ignored_text_api_documents__document_id__ignored_text_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['IgnoredTextUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['IgnoredTextOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  preview_saved_markdown_api_documents__document_id__markdown_preview_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['MarkdownPreview'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  document_media_api_documents__document_id__media_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AssignmentOut'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  assign_media_api_documents__document_id__media_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['AssignmentIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AssignmentOut'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  document_audio_api_documents__document_id__media__media_id__audio_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
        media_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  narration_rules_api_documents__document_id__narration_rules_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['NarrationRulesOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_narration_rules_api_documents__document_id__narration_rules_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['NarrationRulesUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['NarrationRulesOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  preview_narration_rule_api_documents__document_id__narration_rules_preview_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['NarrationRulePreview'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_page_cleanup_api_documents__document_id__page_cleanup_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PageCleanupOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_page_cleanup_api_documents__document_id__page_cleanup_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['PageCleanupUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PageCleanupOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  document_preset_api_documents__document_id__preset_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReadingPresetOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  remove_preset_api_documents__document_id__preset_delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  apply_preset_api_documents__document_id__preset_apply_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['PresetApplyRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReadingPresetOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  save_progress_api_documents__document_id__progress_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ProgressUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  search_document_api_documents__document_id__search_get: {
    parameters: {
      query: {
        q: string;
      };
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SearchResults'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_section_api_documents__document_id__sections__section_index__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
        section_index: number;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SectionContent'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_section_api_documents__document_id__sections__section_index__patch: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
        section_index: number;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['SectionUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentDetail'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_section_characters_api_documents__document_id__sections__section_index__characters_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
        section_index: number;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SectionCharacterOut'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  segment_audio_api_documents__document_id__segments__index__audio_get: {
    parameters: {
      query: {
        pace?: number;
        prefetch?: boolean;
        voice: string;
      };
      header?: never;
      path: {
        document_id: string;
        index: number;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  make_take_api_documents__document_id__segments__index__takes_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
        index: number;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['TakeRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SentenceTakeOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_shelf_api_documents__document_id__shelf_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ShelfUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentSummary'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_effects_api_documents__document_id__sound_effects_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentEffectsOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  add_effect_api_documents__document_id__sound_effects_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['EffectIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EffectOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_effect_api_documents__document_id__sound_effects__effect_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
        effect_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_effect_api_documents__document_id__sound_effects__effect_id__patch: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
        effect_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['EffectUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EffectOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  analyse_section_api_documents__document_id__sound_effects_analyse_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['AnalysisIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AnalysisOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  review_effects_api_documents__document_id__sound_effects_review_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ReviewIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentEffectsOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_styles_api_documents__document_id__styles_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentStylesOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_styles_api_documents__document_id__styles_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        document_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['SegmentStyleUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentStylesOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  preview_markdown_api_documents_markdown_preview_post: {
    parameters: {
      query: {
        filename: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['MarkdownPreview'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  import_markdown_api_documents_markdown_preview_commit_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['MarkdownPreviewInput'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentDetail'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  refresh_markdown_api_documents_markdown_preview_refresh_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['MarkdownPreviewInput'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['MarkdownReadingPreview'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  preview_pdf_api_documents_ocr_preview_post: {
    parameters: {
      query: {
        filename: string;
        firstPage?: number;
        lastPage?: number | null;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PdfPreview'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  import_preview_api_documents_ocr_preview_commit_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['PdfPreviewCommit'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentDetail'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  paste_text_api_documents_text_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['PasteTextRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentDetail'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  upload_document_api_documents_upload_post: {
    parameters: {
      query: {
        epubSections?: string | null;
        filename: string;
        largeText?: string | null;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description OK */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LargeDocumentReview'];
        };
      };
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentDetail'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  import_web_page_api_documents_url_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['WebPageRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentDetail'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_engines_api_engines_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EngineInfo'][];
        };
      };
    };
  };
  uninstall_engine_api_engines__engine_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        engine_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  install_engine_api_engines__engine_id__install_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        engine_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['InstallRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  set_engine_preference_api_engines__engine_id__performance_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        engine_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['DeviceRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EnginePerformance'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  repair_engine_api_engines__engine_id__repair_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        engine_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_engine_api_engines__engine_id__update_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        engine_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  chatterbox_startup_api_engines_chatterbox_startup_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ChatterboxStartup'];
        };
      };
    };
  };
  set_chatterbox_idle_api_engines_chatterbox_startup_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['IdleRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ChatterboxStartup'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  install_accelerator_api_engines_kokoro_accelerator_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['AcceleratorInstallRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  uninstall_accelerator_api_engines_kokoro_accelerator_delete: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  list_exports_api_exports_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ExportOut'][];
        };
      };
    };
  };
  start_export_api_exports_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ExportRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_export_api_exports__job_id__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ExportOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_export_api_exports__job_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  send_to_audiobookshelf_api_exports__job_id__audiobookshelf_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  cancel_export_api_exports__job_id__cancel_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  download_export_api_exports__job_id__download_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  pause_export_api_exports__job_id__pause_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  resume_export_api_exports__job_id__resume_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  document_export_history_api_exports_document_history_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentExportEntry'][];
        };
      };
    };
  };
  export_history_api_exports_history_get: {
    parameters: {
      query?: {
        limit?: number;
        offset?: number;
        q?: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ExportHistoryOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  export_queue_api_exports_queue_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ExportQueueOut'];
        };
      };
    };
  };
  health_api_health_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Health'];
        };
      };
    };
  };
  get_audiobookshelf_api_integrations_audiobookshelf_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AbsSettingsOut'];
        };
      };
    };
  };
  save_audiobookshelf_api_integrations_audiobookshelf_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['AbsSettingsIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AbsSettingsOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  forget_audiobookshelf_api_integrations_audiobookshelf_delete: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  test_audiobookshelf_api_integrations_audiobookshelf_test_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: {
      content: {
        'application/json': components['schemas']['AbsSettingsIn'] | null;
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AbsLibrary'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_jobs_api_jobs_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'][];
        };
      };
    };
  };
  get_job_api_jobs__job_id__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  cancel_job_api_jobs__job_id__cancel_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  lan_status_api_lan_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LanStatus'];
        };
      };
    };
  };
  update_lan_api_lan_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['LanUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LanStatus'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  this_device_api_lan_device_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ThisDevice'];
        };
      };
    };
  };
  remove_all_devices_api_lan_devices_delete: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  remove_device_api_lan_devices__device_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        device_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  pair_device_api_lan_pair_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['PairRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DeviceOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  new_pairing_code_api_lan_pairing_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PairingOut'];
        };
      };
    };
  };
  cancel_pairing_code_api_lan_pairing_delete: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  pairing_qr_api_lan_pairing_qr_svg_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'image/svg+xml': unknown;
        };
      };
    };
  };
  list_collections_api_library_collections_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CollectionOut'][];
        };
      };
    };
  };
  create_collection_api_library_collections_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CollectionIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CollectionOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_collection_api_library_collections__collection_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        collection_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_collection_api_library_collections__collection_id__patch: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        collection_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CollectionUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CollectionOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  set_collection_members_api_library_collections__collection_id__documents_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        collection_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CollectionMembers'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CollectionOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_folders_api_library_folders_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['FolderOut'][];
        };
      };
    };
  };
  create_folder_api_library_folders_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['FolderIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['FolderOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_folder_api_library_folders__folder_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        folder_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_folder_api_library_folders__folder_id__patch: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        folder_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['FolderUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['FolderOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  organize_documents_api_library_organize_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['OrganizeRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentSummary'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_tags_api_library_tags_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['TagOut'][];
        };
      };
    };
  };
  list_works_api_library_works_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['WorkOut'][];
        };
      };
    };
  };
  work_cover_api_library_works__work_id__cover_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        work_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': unknown;
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  set_hidden_api_library_works__work_id__hidden_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        work_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['HiddenUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['WorkOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  open_work_api_library_works__work_id__open_post: {
    parameters: {
      query?: {
        refreshDownload?: boolean;
      };
      header?: never;
      path: {
        work_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentDetail'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  credits_api_library_works_credits_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'text/plain': string;
        };
      };
    };
  };
  remove_book_downloads_api_library_works_downloads_delete: {
    parameters: {
      query?: {
        workId?: string | null;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['IncludedBooksStatus'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  included_book_status_api_library_works_settings_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['IncludedBooksStatus'];
        };
      };
    };
  };
  set_included_books_api_library_works_settings_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['IncludedBooksChoice'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['IncludedBooksStatus'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  assistant_chat_api_local_assistant_chat_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['LocalAssistantChat'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LocalAssistantReply'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  stream_chat_api_local_assistant_chat_stream_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['LocalAssistantTurn'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  assistant_command_api_local_assistant_commands_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['AssistantBuiltinCommand'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AssistantToolReply'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_command_catalog_api_local_assistant_commands_catalog_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AssistantCommandCatalog'];
        };
      };
    };
  };
  handle_command_decision_api_local_assistant_commands_decision_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['AssistantDecision'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AssistantToolReply'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_conversation_api_local_assistant_conversation_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SavedAssistantChat'];
        };
      };
    };
  };
  put_conversation_api_local_assistant_conversation_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['SavedAssistantChat'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SavedAssistantChat'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_assistant_models_api_local_assistant_models_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LocalAssistantModels'];
        };
      };
    };
  };
  assistant_settings_api_local_assistant_settings_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LocalAssistantConfig'];
        };
      };
    };
  };
  save_assistant_settings_api_local_assistant_settings_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['SaveLocalAssistantConfig'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LocalAssistantConfig'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  check_setup_api_local_assistant_setup_get: {
    parameters: {
      query?: {
        provider?: 'ollama' | 'llama-cpp' | 'custom';
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AssistantSetupStatus'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_custom_assistant_settings_api_local_assistant_setup_custom_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CustomAssistantSettings'];
        };
      };
    };
  };
  save_custom_assistant_settings_api_local_assistant_setup_custom_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CustomAssistantUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CustomAssistantSettings'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  forget_custom_assistant_settings_api_local_assistant_setup_custom_delete: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  download_model_api_local_assistant_setup_download_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ChangeAssistantModel'];
      };
    };
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  model_details_api_local_assistant_setup_model_get: {
    parameters: {
      query: {
        model: string;
        provider?: 'ollama' | 'llama-cpp' | 'custom';
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LocalModel'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  remove_model_api_local_assistant_setup_model_delete: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ChangeAssistantModel'];
      };
    };
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  set_local_only_api_local_assistant_setup_privacy_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ConfirmAssistantSetup'];
      };
    };
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  verify_model_api_local_assistant_setup_verify_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['VerifyAssistantModel'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LocalAssistantCheck'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  handle_tool_decision_api_local_assistant_tools_decision_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['AssistantDecision'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AssistantToolReply'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_manuscripts_api_manuscripts_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ManuscriptSummary'][];
        };
      };
    };
  };
  start_manuscript_api_manuscripts_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ManuscriptStart'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Manuscript'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_manuscript_api_manuscripts__manuscript_id__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        manuscript_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Manuscript'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  save_manuscript_api_manuscripts__manuscript_id__put: {
    parameters: {
      query?: {
        /** @description Preserve a recovery point before a bulk edit. */
        protect_previous?: boolean;
      };
      header?: never;
      path: {
        manuscript_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ManuscriptWrite'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Manuscript'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_manuscript_api_manuscripts__manuscript_id__delete: {
    parameters: {
      query: {
        expected_revision: number;
      };
      header?: never;
      path: {
        manuscript_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  export_manuscript_api_manuscripts__manuscript_id__export_get: {
    parameters: {
      query?: {
        chapter_breaks?: boolean;
        contents?: boolean;
        format?: 'docx' | 'md' | 'html' | 'txt' | 'epub';
        include_author?: boolean;
        title_page?: boolean;
      };
      header?: never;
      path: {
        manuscript_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  read_manuscript_api_manuscripts__manuscript_id__read_post: {
    parameters: {
      query?: {
        authoring_preview?: boolean;
        chapter_id?: string | null;
        expected_revision?: number | null;
      };
      header?: never;
      path: {
        manuscript_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DocumentDetail'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_manuscript_revisions_api_manuscripts__manuscript_id__revisions_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        manuscript_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ManuscriptRevision'][];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_manuscript_revision_api_manuscripts__manuscript_id__revisions__revision__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        manuscript_id: string;
        revision: number;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Manuscript'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  restore_manuscript_revision_api_manuscripts__manuscript_id__revisions__revision__restore_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        manuscript_id: string;
        revision: number;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['RestoreManuscriptRevision'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Manuscript'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_media_api_media_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['MediaOut'][];
        };
      };
    };
  };
  import_media_api_media_post: {
    parameters: {
      query: {
        kind: 'music' | 'effect';
        name: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['MediaOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  remove_media_api_media__media_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        media_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  edit_media_api_media__media_id__patch: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        media_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['MediaOptions'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['MediaOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  preview_media_api_media__media_id__audio_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        media_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  replace_media_api_media__media_id__audio_put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        media_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['MediaOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_preferences_api_preferences_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Preferences'];
        };
      };
    };
  };
  put_preferences_api_preferences_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['Preferences'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Preferences'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_dialogue_tags_api_preferences_dialogue_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DialogueTags'];
        };
      };
    };
  };
  put_dialogue_tags_api_preferences_dialogue_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['DialogueTags'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DialogueTags'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  patch_dialogue_tags_api_preferences_dialogue_patch: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json':
          | components['schemas']['AddDialogueTags']
          | components['schemas']['ReplaceDialogueTag']
          | components['schemas']['RemoveDialogueTag'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DialogueTags'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  reset_preferences_api_preferences_reset_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ResetPreferences'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Preferences'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  export_dictionary_api_pronunciation_dictionary_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PronunciationDictionary'];
        };
      };
    };
  };
  clear_dictionary_api_pronunciation_dictionary_clear_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['DictionaryClear'];
      };
    };
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  import_dictionary_api_pronunciation_dictionary_import_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['PronunciationDictionary'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DictionaryImport'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  preview_pronunciation_api_pronunciation_preview_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['PronunciationPreviewIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PronunciationPreviewOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_pronunciations_api_pronunciations_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PronunciationOut'][];
        };
      };
    };
  };
  create_pronunciation_api_pronunciations_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['PronunciationIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PronunciationOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_pronunciation_api_pronunciations__rule_id__put: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        rule_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['PronunciationIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PronunciationOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_pronunciation_api_pronunciations__rule_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        rule_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  word_sounds_api_pronunciations_sounds_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['SoundsIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SoundsOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  available_api_recovery_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CheckpointInfo'][];
        };
      };
    };
  };
  create_api_recovery_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CheckpointInfo'];
        };
      };
    };
  };
  restore_copy_api_recovery__checkpoint_id__restore_copy_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        checkpoint_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['RecoveredCopy'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  verify_api_recovery__checkpoint_id__verify_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        checkpoint_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CheckpointInfo'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_archives_api_recovery_archives_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ArchiveInfo'][];
        };
      };
    };
  };
  make_archive_api_recovery_archives_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['PortableRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ArchiveInfo'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  remove_archive_api_recovery_archives__archive_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        archive_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  download_archive_api_recovery_archives__archive_id__download_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        archive_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  restore_portable_api_recovery_archives__archive_id__restore_copy_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        archive_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['RecoveredCopy'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  verify_portable_api_recovery_archives__archive_id__verify_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        archive_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ArchiveInfo'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  restore_uploaded_api_recovery_archives_restore_upload_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['RecoveredCopy'];
        };
      };
    };
  };
  protection_status_api_recovery_manuscripts_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ProtectionStatus'];
        };
      };
    };
  };
  protection_settings_api_recovery_manuscripts_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ProtectionSettings'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ProtectionStatus'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  back_up_manuscripts_api_recovery_manuscripts_backup_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ManualBackup'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ProtectionStatus'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  choose_backup_directory_api_recovery_manuscripts_choose_directory_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DirectoryChoice'];
        };
      };
    };
  };
  inspect_uploaded_backup_api_recovery_manuscripts_inspect_upload_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SnapshotInfo'];
        };
      };
    };
  };
  show_backup_directory_api_recovery_manuscripts_open_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  restore_uploaded_backup_api_recovery_manuscripts_restore_upload_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Manuscript'];
        };
      };
    };
  };
  backup_snapshots_api_recovery_manuscripts_snapshots_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SnapshotInfo'][];
        };
      };
    };
  };
  preview_backup_api_recovery_manuscripts_snapshots__snapshot_id__preview_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        snapshot_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Manuscript'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  restore_backup_api_recovery_manuscripts_snapshots__snapshot_id__restore_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        snapshot_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Manuscript'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  setup_components_api_setup_components_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SetupComponents'];
        };
      };
    };
  };
  acknowledge_setup_api_setup_components_delete: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SetupComponents'];
        };
      };
    };
  };
  export_simple_tts_api_simple_tts_export_post: {
    parameters: {
      query: {
        voiceId: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['SimpleTtsText'];
      };
    };
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  open_simple_tts_file_api_simple_tts_open_post: {
    parameters: {
      query: {
        filename: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SimpleTtsText'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_library_api_sound_effects_library_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['LibraryOut'];
        };
      };
    };
  };
  get_speech_api_api_speech_api_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SpeechApiStatus'];
        };
      };
    };
  };
  save_speech_api_api_speech_api_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['SpeechApiSettingsIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SpeechApiStatus'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  speech_api_activity_api_speech_api_activity_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SpeechApiActivity'];
        };
      };
    };
  };
  create_token_api_speech_api_token_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SpeechApiToken'];
        };
      };
    };
  };
  revoke_token_api_speech_api_token_delete: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  system_info_api_system_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SystemInfo'];
        };
      };
    };
  };
  clear_cache_api_system_cache_clear_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CleanupResult'];
        };
      };
    };
  };
  record_error_reference_api_system_error_references_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ClientErrorReference'];
      };
    };
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  storage_overview_api_system_storage_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['StorageOverview'];
        };
      };
    };
  };
  storage_items_api_system_storage__category__items_get: {
    parameters: {
      query?: {
        limit?: number;
        offset?: number;
        sort?: 'size' | 'recent';
      };
      header?: never;
      path: {
        category:
          | 'originals'
          | 'reading_text'
          | 'edits'
          | 'audio'
          | 'exports'
          | 'temporary'
          | 'models'
          | 'engines'
          | 'recordings'
          | 'voices'
          | 'books'
          | 'media'
          | 'backups'
          | 'other';
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['StoragePage'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  audio_imports_api_system_storage_audio_imports_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AudioImportEvent'][];
        };
      };
    };
  };
  set_cache_limit_api_system_storage_cache_limit_put: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CacheLimit'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CleanupResult'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  cleanup_item_api_system_storage_cleanup_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['RemoveStorageItem'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CleanupResult'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  generate_api_voice_designer_generations_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['DesignRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  generation_api_voice_designer_generations__job_id__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['DesignResult'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  preview_api_voice_designer_generations__job_id__candidates__candidate_id__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        candidate_id: string;
        job_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/wav': unknown;
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  save_api_voice_designer_generations__job_id__save_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        job_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['SaveCandidate'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceProfileOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  list_profiles_api_voice_profiles_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceProfileOut'][];
        };
      };
    };
  };
  create_profile_api_voice_profiles_post: {
    parameters: {
      query: {
        bassDb?: number;
        consent: boolean;
        lowCut?: boolean;
        name: string;
        noiseReduction?: number;
        source?: 'recording' | 'import';
        trebleDb?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceProfileOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_profile_api_voice_profiles__profile_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  update_profile_api_voice_profiles__profile_id__patch: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ProfileUpdate'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceProfileOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  remove_tuning_api_voice_profiles__profile_id__adapter_delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceProfileOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  export_voice_api_voice_profiles__profile_id__export_get: {
    parameters: {
      query?: {
        confirm?: boolean;
      };
      header?: never;
      path: {
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/zip': unknown;
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  create_matched_api_voice_profiles__profile_id__matched_voice_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody?: {
      content: {
        'application/json': components['schemas']['MatchedVoiceIn'] | null;
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['MatchedVoiceOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  reference_audio_api_voice_profiles__profile_id__reference_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  build_styles_api_voice_profiles__profile_id__styles_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  restore_styles_api_voice_profiles__profile_id__styles_restore_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceProfileOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  start_tuning_api_voice_profiles__profile_id__tuning_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  discard_tuning_api_voice_profiles__profile_id__tuning_delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceProfileOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  keep_tuning_api_voice_profiles__profile_id__tuning_keep_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceProfileOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  tuning_sample_api_voice_profiles__profile_id__tuning_samples__arm___index__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        arm: 'current' | 'tuned';
        index: number;
        profile_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  analyze_recording_api_voice_profiles_analyze_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['RecordingCheck'];
        };
      };
    };
  };
  list_blends_api_voice_profiles_blends_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['BlendOut'][];
        };
      };
    };
  };
  create_blend_api_voice_profiles_blends_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['BlendIn'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['BlendOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_blend_api_voice_profiles_blends__blend_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        blend_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  preview_cleanup_api_voice_profiles_cleanup_preview_post: {
    parameters: {
      query?: {
        bassDb?: number;
        lowCut?: boolean;
        noiseReduction?: number;
        trebleDb?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/wav': unknown;
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  consent_statement_api_voice_profiles_consent_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ConsentInfo'];
        };
      };
    };
  };
  import_voice_api_voice_profiles_import_post: {
    parameters: {
      query: {
        consent: boolean;
        name?: string | null;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceProfileOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  preview_voice_file_api_voice_profiles_import_preview_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoicePreview'];
        };
      };
    };
  };
  list_sessions_api_voice_sessions_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceSessionOut'][];
        };
      };
    };
  };
  create_session_api_voice_sessions_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: {
      content: {
        'application/json': components['schemas']['SessionCreate'] | null;
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceSessionOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  get_session_api_voice_sessions__session_id__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        session_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceSessionOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_session_api_voice_sessions__session_id__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        session_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  build_voice_api_voice_sessions__session_id__build_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        session_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['JobOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  candidate_sample_api_voice_sessions__session_id__candidates__index__samples__sample__get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        index: number;
        sample: number;
        session_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  finish_session_api_voice_sessions__session_id__finish_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        session_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['FinishRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceProfileOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  import_recording_api_voice_sessions__session_id__import_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        session_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceSessionOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  save_take_api_voice_sessions__session_id__takes__number__put: {
    parameters: {
      query?: {
        promptId?: string | null;
        text?: string | null;
      };
      header?: never;
      path: {
        number: number;
        session_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['TakeOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  delete_take_api_voice_sessions__session_id__takes__number__delete: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        number: number;
        session_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  take_audio_api_voice_sessions__session_id__takes__number__audio_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        number: number;
        session_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/wav': unknown;
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  previous_take_audio_api_voice_sessions__session_id__takes__number__previous_audio_get: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        number: number;
        session_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/wav': unknown;
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  restore_take_api_voice_sessions__session_id__takes__number__restore_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        number: number;
        session_id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['TakeOut'];
        };
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
  check_microphone_api_voice_sessions_microphone_check_post: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['RecordingCheck'];
        };
      };
    };
  };
  list_voices_api_voices_get: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['VoiceInfo'][];
        };
      };
    };
  };
  preview_voice_api_voices__voice_id__preview_post: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        voice_id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['PreviewRequest'];
      };
    };
    responses: {
      /** @description Successful Response */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Validation Error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['HTTPValidationError'];
        };
      };
    };
  };
}
