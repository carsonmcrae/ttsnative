---
bump: minor
desktop: changed
browser: changed
phone: limited: voices and their fine-tunes are managed on the computer running TTSNative
website: unchanged
docs: changed
macos: limited: voice cloning runs on the computer version only
ios: limited: voice cloning runs on the computer version only
android: limited: voice cloning runs on the computer version only
---

## New

- Set how strongly a fine-tuned voice uses its fine-tune, and turn it down if it sounds overdone.

## Improved

- The app includes fewer outside components, and built-in voices sound the same as before.
- Voice cloning installs fewer components. If you use it, the app will offer to update the voice engine.

## Fixed

- Built-in voices now start when your Windows user name has accented or non-English letters.
- A folder path written in double quotes in the settings file keeps its backslashes on Windows.

## Technical

- Run Kokoro with `engines/kokoro_model.py` (parts ported from `kokoro-onnx`, MIT) and eSpeak NG through `engines/espeak.py`; read settings in `config.py`. Removes `kokoro-onnx`, `phonemizer`, `joblib`, `cloudpickle`, `dlinfo`, `attrs`, `pydantic-settings` and `python-dotenv` (ADR-29).
- Depend on the seven Radix parts in use instead of `radix-ui`, and drop `clsx`: 30 npm packages fewer.
- Voice-cloning worker: 14 unused packages leave the lock, including `pre-commit`, `virtualenv`, `spacy-pkuseg` and `pykakasi`. The lock change means installed copies are offered the in-place update.
- `PATCH /api/voice-profiles/{id}` accepts `fineTuneStrength` (10–100), stored beside the adapter. Older versions ignore it and play at full strength.
- Record two trials with their measurements: narration that continues from the sentences before, not adopted after blind listening (ADR-30), and voice cloning without PyTorch, proposed (ADR-31).
