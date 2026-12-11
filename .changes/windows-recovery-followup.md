---
bump: minor
desktop: changed
browser: limited: automatic backups before a signed update apply to the direct Windows app
phone: limited: automatic backups before a signed update apply to the direct Windows app
website: changed
docs: changed
---

## New

- Create a verified library backup with exports before starting an update from the direct Windows app.

## Improved

- Find the Microsoft Store, Windows installer, and source setup routes from the website even when a direct download is unavailable.

## Security & reliability

- Before a direct Windows update starts the installer, TTSNative stops library writes and verifies a fresh Complete backup.
- TTSNative asks you to save an unsaved Writing Desk draft before closing or updating the Windows app.

## Technical

- Verify installer availability and exact release companions, and document library compatibility and rollback boundaries for each published Windows release.
