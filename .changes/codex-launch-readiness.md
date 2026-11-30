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
- Navigate to the previous or next page from the Windows title bar and collapse the sidebar.

## Improved

- Choose the Microsoft Store or the direct Windows installer on the download page, with source setup instructions for macOS and Linux.
- Open one Settings category at a time and restore default appearance and playback preferences.
- Read release notes, release history, and book credits in wider dialogs.

## Fixed

- Characters keep their assigned voices with present-tense dialogue tags such as “murmurs,” “replies,” and “demands,” including tags after closing punctuation.

## Security & reliability

- The Windows app can reject malformed navigation addresses without closing unexpectedly.

## Technical

- Reapply the pending npm, Python, Rust, and Actions updates, including both RustSec desktop fixes.
- Recognize more English dialogue tags without changing stored sentence indexes.
- Render bounded PDF images with PDFium and use an optional local Tesseract executable for recognition.
- Keep document batches on the existing upload endpoint and stop unsent files at the paired-device work limit.
