---
bump: minor
desktop: changed
browser: changed
phone: limited: confirm large file imports on the host computer, then read on a paired phone
website: pending-release
docs: changed
macos: changed
ios: limited: the standalone preview has a separate file reader
android: limited: the standalone preview has a separate file reader
---

## New

- When a file contains more than two million characters, you can add it after a warning on your computer. For large EPUBs, you can also pick the sections you want to hear and keep the whole original.

## Fixed

- Bug reports leave the description open for your own words and keep the error ID in diagnostics.

## Technical

- Match each large import decision to the file digest and keep archive and remote safeguards. Local edits and undo can work on books above the import threshold.
