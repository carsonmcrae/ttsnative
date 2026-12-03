---
bump: patch
desktop: changed
browser: changed
phone: changed
website: unchanged
docs: unchanged
---

## Fixed

- The app waits briefly for an unresponsive voice engine to exit before continuing.

## Technical

- Wait for the worker process to exit after force-killing it and log a warning if the bounded wait expires.
