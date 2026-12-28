---
bump: patch
desktop: changed
browser: limited: only the Direct desktop app can install signed Windows updates
phone: limited: Windows updates are installed on the computer
website: unchanged
docs: changed
---

## Fixed

- The Direct Windows app retries update checks and downloads after brief connection failures and shows each retry while installing.

## Technical

- Bound updater connection and idle times, retry only transient reads and correlate redacted desktop diagnostics with the displayed error ID.
