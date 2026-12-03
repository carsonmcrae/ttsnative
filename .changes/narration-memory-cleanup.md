---
bump: patch
desktop: changed
browser: changed
phone: changed
website: unchanged
docs: changed
---

## Fixed

- Release narration audio when reading finishes, the sleep timer stops playback, or you move to another sentence while paused.
- Release obsolete narration while waiting after a seek or a voice or pace change, and cancel unfinished prefetch when generation fails.
- Pressing Pause keeps narration stopped even if the audio was still starting or the sentence had just ended.

## Technical

- Clear obsolete narration prefetch and update Media Session metadata only when its displayed contents change.
