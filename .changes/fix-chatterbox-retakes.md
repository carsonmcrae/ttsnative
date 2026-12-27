---
bump: minor
desktop: changed
browser: changed
phone: changed
website: changed
docs: changed
---

## New

- Try another Chatterbox take for the current passage in Simple TTS or compare and keep takes in the Library player.

## Fixed

- Chatterbox retries speech that directly copies a distinctive stretch of the voice sample.
- Upload failures keep the original error ID, including for individual files in a batch.
- Audiobookshelf asks for a new key when the server address changes.
- Screen readers can identify grouped editing and playback controls and hear updates while a sentence loads.

## Technical

- Check historical paragraph indentation and ignored narration offsets across line breaks.
- Separate preview takes in the audio cache, bound the list of recent alternatives and refresh eligible web, server, Chatterbox and desktop dependencies.
