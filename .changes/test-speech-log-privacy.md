---
bump: minor
desktop: changed
browser: changed
phone: changed
website: pending-release
docs: changed
macos: changed
ios: limited: the standalone reader uses installed device voices and system volume without the Library music mixer
android: limited: the standalone reader uses installed device voices and system volume without the Library music mixer
---

## New

- Turn background music on or off once and the Library remembers your choice on this device.
- Adjust narration volume directly in Simple TTS and keep the same setting when you return to the Library.

## Improved

- Quiet voices get a gentle lift in playback and new exports while music and sound effect settings stay where you put them.
- Chatterbox takes extra care to avoid repeating your voice sample when a sentence starts with the same words.

## Technical

- Keep a continuous later part of suitable voice prompts, check for near copies and retry a copied style with the same speaker and adapter.
- Refresh generated speech when prompt handling or speech levels change and retain original recordings, text and take selections.
- Verify background audio by counting track fades separately from interface and effect sources.
- Stabilize the speech log privacy test with a fixed public error ID and keep private values out of assertion messages.
