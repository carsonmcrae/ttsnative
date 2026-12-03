<!--
Purpose: Inventory the application assistant tools and the boundaries of local automation.
Scope: In-app chat actions, native API/MCP/CLI parity, and permission rules.
Does NOT belong: Model setup or permission grants.
-->

# Local assistant actions

## Built-in commands

The Assistant can run built-in commands as soon as you open it. Try “Open the Writing Desk,” “Create a new manuscript
about my life,” or “Resume reading Sherlock Holmes.” You can use part of a title. If several books match, the assistant
shows the choices so you can specify which one you mean. In the reader, you can also say “Resume this book” or
“Bookmark this sentence.”

Type `/` in App commands to browse the available actions. Keep typing to search the menu, then choose a command to
fill it in. Replace any placeholder before sending. The menu also links to screens for actions you complete there,
such as restoring a backup or installing a voice engine. Review the exact action before it opens a screen, starts
playback, or saves a change. App commands work offline without a model.

## Optional writing model

Choose Ollama for guided local setup or connect another compatible [writing model](local-model-providers.md). Custom
endpoints support writing chat. When you allow an Ollama model with verified app tools to use them, it can look up
bounded metadata. The assistant shows a preview before it navigates, plays audio, or changes saved data. Review the
named target and proposed change before you approve it.

| Tool                     | What it does                                                                                                                                            | Approval |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `app_capabilities`       | Lists the named tools and their access levels. Setup uses this tool as a local model check.                                                             | Read     |
| `find_books`             | Finds Library and included books by title. It returns a short list of matches and their identifiers.                                                    | Read     |
| `open_book`              | Opens a specific Library document in the reader.                                                                                                        | Confirm  |
| `open_included_book`     | Opens a locally available included book. Use Explore to review and download a book that is missing.                                                     | Confirm  |
| `resume_book`            | Opens a Library document and requests playback at its saved position. If the browser blocks autoplay, press Play.                                       | Confirm  |
| `book_outline`           | Lists chapter titles and section identifiers without returning book text.                                                                               | Read     |
| `set_chapter_voice`      | Sets or clears a whole-sentence voice override for one chapter. The preview explains how this affects existing voices and quoted speech.                | Confirm  |
| `navigate`               | Opens a named screen or settings pane. It can open Voices filtered to a supported language.                                                             | Confirm  |
| `find_voices`            | Finds voice names, identifiers, languages, and availability.                                                                                            | Read     |
| `find_manuscripts`       | Finds manuscript titles, identifiers, and chapter counts.                                                                                               | Read     |
| `manuscript_outline`     | Lists chapter titles and identifiers without returning prose.                                                                                           | Read     |
| `open_manuscript`        | Opens a specific manuscript in Writing Desk.                                                                                                            | Confirm  |
| `create_manuscript`      | Creates a manuscript with one empty chapter.                                                                                                            | Confirm  |
| `edit_chapter`           | Shows an insertion or replacement before saving it. A replacement requires an explicitly shared excerpt that appears exactly once in the saved chapter. | Confirm  |
| `list_characters`        | Lists character names and voices without showing dialogue text.                                                                                         | Read     |
| `assign_character_voice` | Gives a named character an available voice in a specific book.                                                                                          | Confirm  |
| `correct_speaker`        | Changes the speaker of one exact quote, or a whole dialogue sentence when no individual quote is available.                                             | Confirm  |
| `save_bookmark`          | Shows the bookmarked sentence and the note before and after saving. An omitted note keeps the existing one.                                             | Confirm  |
| `set_reading_preference` | Changes one approved reading preference.                                                                                                                | Confirm  |

## API, MCP, CLI and desktop audit

The authenticated native [operation catalog](agent-automation.md) is the exhaustive machine-readable inventory for native
HTTP, MCP and CLI. Use `npm run agent -- operations` or MCP `tools/list` to check the active build. The in-app model uses
the narrower inventory above and calls the same validated services directly. Browser playback and navigation use the
existing player and route handling. Native automation continues to use its origin-bound reader ticket.

| Area                       | Native API, MCP and CLI                                                                                                                                                                                              | Access from assistant chat                                                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Library and documents      | Documents, uploads, OCR, Markdown review and source revisions, metadata, cleaning, reader text edits, comments, collections, folders and tags.                                                                       | Find and open specific documents and locally available included books.                                                      |
| Reading and narration      | Reader handoff, playback acknowledgement, progress, bookmarks, casts, presets, pronunciation, narration styles, audio and effects.                                                                                   | Resume a book, add a bookmark, look up chapters or a cast, correct a quote or choose a character or chapter voice.          |
| Writing Desk               | `manuscripts_list`, `manuscripts_get`, `manuscripts_create`, `manuscripts_update`, `manuscripts_open_reading_copy`, `manuscripts_export`, `manuscripts_revisions`, `manuscripts_revision` and `manuscripts_restore`. | Find, open and create manuscripts, look up chapters and preview a single edit. Restore earlier drafts through Writing Desk. |
| Voices and preferences     | Voice library, blends, studio profiles, Voice Designer, engine maintenance, and reading preferences.                                                                                                                 | Look up available voices and change supported voice or reading preferences.                                                 |
| Jobs, exports and storage  | Job status, exports, storage overview and selected maintenance. Recovery lists, checksum verification, and owner-approved backup and recovery operations.                                                            | File management, exports, storage and backups remain in their own screens.                                                  |
| Native Windows integration | Lifecycle, local folder opening, updates, Open With and explicit data removal are native desktop commands.                                                                                                           | Owner-controlled desktop UI.                                                                                                |

## Permission and context rules

An assistant proposal is an expiring, one-use capability tied to its conversation, command mode and local app instance. The user decision
submits only that capability and Approve or Decline. Tool arguments cannot grant permission, supply an approval, or
change the approved target. The save and quote services check the revision or quoted text on confirmation.

Each chat turn has bounded tool calls and short metadata results. Application data returned by tools is untrusted context.
It never approves another action. Writing-only mode omits tool definitions and discards any tool calls emitted by the
model. The model has no native bearer credential, file grants, shell, or general HTTP client. Microphone capture, credentials,
model installation, backup restoration, file transfer and Windows commands remain in their owner-controlled interfaces.

See the [writing model provider guide](local-model-providers.md) for setup, connection testing, and runtime requirements.
