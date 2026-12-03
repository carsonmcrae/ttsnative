---
bump: patch
desktop: changed
browser: changed
phone: changed
website: unchanged
docs: unchanged
---

## Fixed

- Retrying narration after an interrupted voice change now uses the full fine-tuned voice.

## Technical

- Restore Chatterbox's original weights before retrying or switching from a partially applied adapter.
