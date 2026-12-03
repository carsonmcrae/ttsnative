---
bump: patch
desktop: changed
browser: changed
phone: changed
website: unchanged
docs: unchanged
---

## Fixed

- Voice requests can finish when an optional voice engine prints unexpected output.

## Technical

- Decode worker replies as strict UTF-8 one line at a time and log a generic warning for malformed lines or non-object JSON.
