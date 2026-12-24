---
bump: patch
desktop: changed
browser: limited: this dependency ships only in the native Windows shell
phone: limited: this dependency ships only in the native Windows shell
website: unchanged
docs: unchanged
---

## Fixed

- Keep the Windows app’s connection library current for app updates and opening local files.

## Technical

- Update Rustls to 0.23.48 and retain the same Ring provider as the current Tauri updater.
