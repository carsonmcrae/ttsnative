---
bump: patch
desktop: changed
browser: changed
phone: limited: paired phones can import large documents where document uploads are allowed. Voice Studio and backup restores stay on the host computer
website: unchanged
docs: changed
---

## Improved

- Import larger books, covers, recordings, and backups. The app warns about large files and explains if disk space or a document's contents prevent processing.

## Fixed

- The reading position follows narration again after using the keyboard to jump to another sentence.

## Technical

- Stream local file uploads to disk with free-space checks. Windows file associations use the same importer without buffering the file in the webview.
