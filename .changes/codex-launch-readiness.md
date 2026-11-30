---
bump: minor
desktop: changed
browser: changed
phone: changed
website: changed
docs: changed
---

## New

- Import several documents at once and see which files were added or need attention.
- Read scanned PDF pages with optional text recognition installed on the computer running TTSNative.
- Preview and correct multiple page ranges from a PDF and save them together as one document.
- Review suggested speakers, correct uncertain lines, and teach the reader custom dialogue tags.
- Queue MP3 or M4B audiobooks for up to ten books, with a voice, pace, format, and chapter range for each.
- Search exports by title, file name, format, or status, and page through the history.
- Follow individual words when the English Kokoro voice provides matching word timings.
- Open a supported file from Windows File Explorer, or share one to the installed Android web app
  when it is served over trusted HTTPS.
- Download included books when you want them on Windows. Enable them in Settings, then remove
  downloaded originals when you need the space.
- Go back or forward from the toolbar, collapse the sidebar, or click the TTSNative logo to return to All documents.
- Choose how many times each sentence plays and whether to highlight the sentence, individual words, or neither.

- Start with a guided walkthrough. Search Help & Tutorials offline, or press Ctrl+K (Cmd+K on Mac) to find documents, passages, voices, settings, and help.
- Assign aliases to characters and carry their aliases and voices into another book with a saved cast.
- Record a short pronunciation reference to compare by ear, and back up or import the library-wide pronunciation dictionary.
- Download Kristin and Norman, two optional US English Piper voices for reading and exports.

## Improved

- Choose the Microsoft Store or the direct Windows installer on the download page, with source setup instructions for macOS and Linux.
- Find related Settings together under category headings and restore appearance, reading, playback, or the default voice separately.
- Zoom the Windows app with keyboard shortcuts or an Appearance setting.
- Read release notes, release history, and book credits in wider dialogs.
- Search and page through your saved pronunciation rules and dialogue tags.
- Mark favorite voices on this device, filter by engine, published grade and availability, and sort by name or grade.
- Browse your library, update reading settings, and manage exports from a compatible local assistant.
- Find public guides for offline reading, audiobook exports, character voices, and other common workflows.

## Fixed

- Settings and the sidebar show the release number without the development build suffix.
- The Windows app keeps a single title bar after upgrades, and the Library header fits narrower windows.
- Characters keep their assigned voices with present-tense dialogue tags such as “murmurs,” “replies,” and “demands,” including tags after closing punctuation.

## Security & reliability

- The Windows app can reject malformed navigation addresses without closing unexpectedly.
- Pairing limits what phones can access, and turning off phone access also stops a connection that is still starting.

## Technical

- Reapply the pending npm, Python, Rust, and Actions updates, including both RustSec desktop fixes.
- Recognize a wider range of English dialogue, including inflected tags and several speakers in one sentence, while preserving the source text and sentence indexes.
- Render bounded PDF images with PDFium and use an optional local Tesseract executable for recognition.
- Keep document batches on the existing upload endpoint and stop unsent files at the paired-device work limit.
- Add a loopback-only API operation catalog, a CLI dispatcher and a stdio MCP server that share the app's validation.
- Update individual dialogue tags atomically across windows and paired devices.
