---
bump: minor
desktop: changed
browser: changed
phone: limited: Playback progress and retries are available. Change the idle time on the host computer.
website: changed
docs: changed
---

## New

- See when Chatterbox verifies files, loads the model and generates speech. A timer shows how long you have waited.
- Keep Chatterbox loaded for 30 minutes or an hour between readings in Settings → Engines & models. The default remains ten minutes unless configured otherwise.

## Fixed

- Slow actions show a waiting indicator. Retry failed loads and Simple TTS file imports without reloading the app. If a change may already have been saved, check its result before trying again.

## Technical

- Keep full model integrity verification on every cold start. Only the host can change the idle interval.
- Bound waits for server responses and preserve error IDs without automatically repeating writes.
