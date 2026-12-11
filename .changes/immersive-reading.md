---
bump: minor
desktop: changed
browser: changed
phone: changed
website: pending-release
docs: changed
---

## New

- Open Immersive Reading Mode for a book-like view with adjustable reading zoom that keeps your place and narration as you switch views.

## Fixed

- Recoverable errors include a GitHub bug-report link with an error ID and basic diagnostics, including when the Windows app cannot start.
- Windows startup returns to recovery controls when a restart fails, and error references stay available in local logs after reopening the app.

## Technical

- Deduplicate error references across retries, bound journal traffic, and guard native startup against stale operations.
