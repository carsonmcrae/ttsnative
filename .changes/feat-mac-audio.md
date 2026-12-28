---
bump: minor
desktop: limited: Windows already has a native folder picker
browser: changed
phone: limited: only the computer running TTSNative can choose a backup destination
macos: changed
ios: limited: the iPhone app has no desktop manuscript backups or access to the host filesystem
android: limited: the Android app has no desktop manuscript backups or access to the host filesystem
website: unchanged
docs: changed
---

## New

- When running TTSNative on a Mac, choose the manuscript backup folder in a system dialog and save the location when ready.

## Technical

- Use the host-only folder picker on macOS and protect the whole application bundle from backup writes.
