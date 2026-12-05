---
bump: patch
desktop: changed
browser: limited: data removal runs inside the installed Windows app
phone: limited: data removal runs inside the installed Windows app
website: unchanged
docs: changed
---

## Fixed

- Delete your TTSNative data from the Windows app and see a warning if any files could not be removed.

## Technical

- Close WebView2 and the backend before erasing the two app-owned folders inside the main process.
  Keep the single-instance lock during removal and guard directory identity and reparse boundaries.
