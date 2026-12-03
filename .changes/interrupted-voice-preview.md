---
bump: patch
desktop: changed
browser: changed
phone: changed
website: unchanged
docs: unchanged
---

## Fixed

- Narration keeps the selected voice after an interrupted voice preview.

## Technical

- Invalidate the Chatterbox voice selection before auditioning so the next render restores its requested conditioning after an error.
