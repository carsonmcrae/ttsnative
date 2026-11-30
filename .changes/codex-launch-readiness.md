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
- Preview a page range in a PDF, correct the recognized text, and save it to the library.
- Review suggested speakers, correct individual quotes, and teach the reader custom dialogue tags.
- Queue separate MP3 or M4B audiobooks for up to five books at a time.
- Follow individual words when the English Kokoro voice provides matching word timings.
- Open a supported file from Windows File Explorer, or share one to the installed Android web app
  when it is served over trusted HTTPS.
- Download included books when you want them on Windows. Enable them in Settings, then remove
  downloaded originals when you need the space.
- Go back or forward from the toolbar in the Windows app and browser, and collapse the sidebar.
- Choose how many times each sentence plays and whether to highlight the sentence, individual words, or neither.

- Download Kristin and Norman, two optional US English Piper voices for reading and exports.

## Improved

- Choose the Microsoft Store or the direct Windows installer on the download page, with source setup instructions for macOS and Linux.
- Find related Settings together under category headings and restore default appearance and playback preferences.
- Zoom the Windows app with keyboard shortcuts or an Appearance setting.
- Read release notes, release history, and book credits in wider dialogs.
- Search and page through your saved pronunciation rules and dialogue tags.
- Filter the voice library by engine, published grade and availability, and sort by name or grade.
- Browse your library, update reading settings, and manage exports from a compatible local assistant.

## Fixed

- Settings and the sidebar show the release number without the development build suffix.
- The Windows app keeps a single title bar after upgrades, and the Library header fits narrower windows.
- Characters keep their assigned voices with present-tense dialogue tags such as “murmurs,” “replies,” and “demands,” including tags after closing punctuation.

## Security & reliability

- The Windows app can reject malformed navigation addresses without closing unexpectedly.
- Pairing limits what phones can access, and turning off phone access also stops a connection that is still starting.

## Technical

- Reapply the pending npm, Python, Rust, and Actions updates, including both RustSec desktop fixes.
- Recognize more English dialogue tags without changing stored sentence indexes.
- Render bounded PDF images with PDFium and use an optional local Tesseract executable for recognition.
- Keep document batches on the existing upload endpoint and stop unsent files at the paired-device work limit.
- Add a loopback-only API operation catalog, a CLI dispatcher and a stdio MCP server that share the app's validation.
- Update individual dialogue tags atomically across windows and paired devices.
