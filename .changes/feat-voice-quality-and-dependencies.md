---
bump: minor
desktop: changed
browser: changed
phone: limited: a phone can choose a word's sounds, but hears it and manages voices on the computer running TTSNative
website: pending-release
docs: changed
macos: limited: pronunciation rules and voice cloning run on the computer version only
ios: limited: pronunciation rules and voice cloning run on the computer version only
android: limited: pronunciation rules and voice cloning run on the computer version only
---

## New

- Choose exactly how a name or word sounds by picking its vowels from a list, such as “oh, as in go”, or by typing it in the phonetic alphabet (IPA).
- Get spellings to try when a cloned or designed voice says a word wrong, and hear each one as you choose it.
- Set how strongly a fine-tuned voice uses its fine-tune, and turn it down if it sounds overdone.

## Improved

- The app includes fewer outside components, and built-in voices sound the same as before.
- Voice cloning installs fewer components. If you use it, the app will offer to update the voice engine.

## Fixed

- Built-in voices now start when your Windows user name has accented or non-English letters.
- A folder path written in double quotes in the settings file keeps its backslashes on Windows.

## Technical

- Pronunciation rules accept `ipa` beside `sayAs`; engines declare `exactSounds`. `POST /api/pronunciations/sounds` returns a word's sounds and spellings, and `POST /api/pronunciation-preview` accepts `ipa`. Sounds are kept in `pronunciation_sounds`, beside schema 28, so earlier versions still open the library. Dictionaries with sounds use format version 2 (ADR-32, #225).
- Run Kokoro with `engines/kokoro_model.py` (parts ported from `kokoro-onnx`, MIT) and eSpeak NG through `engines/espeak.py`; read settings in `config.py`. Removes `kokoro-onnx`, `phonemizer`, `joblib`, `cloudpickle`, `dlinfo`, `attrs`, `pydantic-settings` and `python-dotenv` (ADR-29).
- Depend on the seven Radix parts in use instead of `radix-ui`, and drop `clsx`: 30 npm packages fewer.
- Voice-cloning worker: 14 unused packages leave the lock, including `pre-commit`, `virtualenv`, `spacy-pkuseg` and `pykakasi`. The lock change means installed copies are offered the in-place update.
- `PATCH /api/voice-profiles/{id}` accepts `fineTuneStrength` (10–100), stored beside the adapter. Older versions ignore it and play at full strength.
- Record two trials with their measurements: narration that continues from the sentences before, not adopted after blind listening (ADR-30), and voice cloning without PyTorch, set aside (ADR-31).
