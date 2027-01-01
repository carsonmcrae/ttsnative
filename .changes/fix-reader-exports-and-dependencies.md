---
bump: minor
desktop: changed
browser: changed
phone: changed
website: pending-release
docs: changed
macos: changed
ios: limited: the standalone phone preview does not export audiobooks
android: limited: the standalone phone preview does not export audiobooks
---

## New

- See how long an export has been running and how much narration time remains in the current chapter and the whole queue.

## Fixed

- Indented paragraphs now indent each line after a hard return while wrapped lines stay flush with the margin.

## Improved

- The exact sound picker now explains that Chatterbox reads your chosen spelling and cannot read phonetic symbols directly.

## Technical

- Track export timing in memory and expose estimates through the existing read-only queue response.
- Update the locked npm glob matchers and YAML parser, and apply the zbus security backports in the desktop lock.
