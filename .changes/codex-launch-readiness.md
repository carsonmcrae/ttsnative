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

## Improved

- Choose the Microsoft Store or the direct Windows installer on the download page, with source setup instructions for macOS and Linux.

## Fixed

- Characters keep their assigned voices with present-tense dialogue tags such as “murmurs,” “replies,” and “demands,” including tags after closing punctuation.

## Security & reliability

- The Windows app can reject malformed navigation addresses without closing unexpectedly.

## Technical

- Reapply the pending npm, Python, Rust, and Actions updates, including both RustSec desktop fixes.
- Recognize more English dialogue tags without changing stored sentence indexes.
- Render bounded PDF images with PDFium and use an optional local Tesseract executable for recognition.
- Keep document batches on the existing upload endpoint and stop unsent files at the paired-device work limit.
