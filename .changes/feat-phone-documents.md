---
bump: none
desktop: unchanged
browser: unchanged
phone: unchanged
website: unchanged
docs: changed
macos: limited: the desktop preview already uses the shared server's PDF importer
ios: changed
android: changed
---

## Technical

- Add local, bounded PDF text extraction to both internal phone previews using iOS PDFKit and the Android 15 or later isolated system PDF renderer. Keep original page numbers, report pages skipped for missing text and let readers retry a failed import without changing the draft. Pass Android import results as data to the bundled reader without embedding document text in JavaScript.
