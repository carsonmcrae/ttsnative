# Feature suggestions from comparable open-source apps

For current follow-ups, see the [TTSNative backlog](../backlog.md). This comparison records the
projects and capabilities that informed the October and November 2026 recommendations.

Research date: 2026-10-20. Star counts and features were read on each project's own GitHub page that
day. Nothing was downloaded, installed or run, and no code was copied. Each entry is marked
**verified** (read on the project's page) or **inference** (our own reasoning). GPL and AGPL projects
can inform ideas but their code can't be copied into MIT TTSNative.

## Projects surveyed (500+ stars)

| Project                                                                  | Stars | Licence      | Most relevant features (verified)                                                                                                        |
| ------------------------------------------------------------------------ | ----- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [ebook2audiobook](https://github.com/DrewThomasson/ebook2audiobook)      | 20.4k | Apache-2.0   | Many ebook formats and OCR; M4B/FLAC/OGG with chapters and metadata; inline `[break]`, `[pause:N]`, `[voice:…]` tags; resumable sessions |
| [audiblez](https://github.com/santinic/audiblez)                         | 8.8k  | MIT          | EPUB to M4B with chapter picking; speed 0.5–2.0; Kokoro voices; GUI                                                                      |
| [abogen](https://github.com/denizsafak/abogen)                           | 6.1k  | MIT          | Voice mixer saved as profiles; subtitle modes (SRT/ASS, word groups); per-file queue; M4B; Audiobookshelf upload                         |
| [Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI)               | 5.6k  | Apache-2.0   | OpenAI-compatible speech API; weighted voice mixes; inline pause/IPA/voice tokens; word timestamps; streaming                            |
| [OpenReader](https://github.com/richardr1126/openreader)                 | ~544  | MIT          | Plays while generating; reuses the playback cache for export; word highlighting via alignment; layout-aware PDF; M4B                     |
| [AllTalk TTS](https://github.com/erew123/alltalk_tts)                    | 2.4k  | AGPL-3.0     | Several engines; narrator and character voices; bulk editor; fine-tuning; low-VRAM mode                                                  |
| [TTS-WebUI](https://github.com/rsxdalv/TTS-WebUI)                        | 3.3k  | MIT\*        | 15+ models; RVC, Demucs, Resemble Enhance, Whisper tools; extension manager (\*some dependencies are GPL or CC BY-NC)                    |
| [Chatterbox-TTS-Server](https://github.com/devnen/Chatterbox-TTS-Server) | 1.5k  | MIT          | Adjustable chunk size; seeds for repeatable output; voice folder and presets; UI state that survives reloads                             |
| [Audiobookshelf](https://github.com/advplyr/audiobookshelf)              | 14.7k | GPL-3.0      | Progress synced across devices; mobile apps with offline listening; chapter editor; RSS feeds; backups                                   |
| [Readest](https://github.com/readest/readest)                            | 25.5k | AGPL-3.0     | EPUB3 Media Overlays (read-along); dictionary and Wikipedia lookup; translation; KOReader and Readwise sync                              |
| [KOReader](https://github.com/koreader/koreader)                         | 30.5k | AGPL-3.0     | Dictionaries, OPDS/calibre catalogues, reflowing scanned PDFs                                                                            |
| [Foliate](https://github.com/johnfactotum/foliate)                       | 8.8k  | GPL-3.0      | Popup footnotes, hyphenation, vertical writing, Wikipedia lookup                                                                         |
| [Thorium Reader](https://github.com/edrlab/thorium-reader)               | 2.9k  | BSD-3-Clause | Screen-reader support (NVDA, JAWS, Narrator, VoiceOver); DAISY books; letter/word/line spacing; sepia and night themes                   |
| [epub2tts](https://github.com/aedocw/epub2tts)                           | 963   | Apache-2.0   | A different speaker per chapter; M4B with chapters and cover; resume; skip links and footnotes                                           |
| [Speech Note](https://github.com/mkiol/dsnote)                           | 1.7k  | MPL-2.0      | Offline speech-to-text, TTS and translation; reads subtitles in sync; global shortcuts                                                   |
| [Read Aloud](https://github.com/ken107/read-aloud)                       | 1.8k  | MIT          | Reads any web page with highlighting; speed and pitch; keyboard shortcuts                                                                |
| [Speaches](https://github.com/speaches-ai/speaches)                      | 3.7k  | MIT          | OpenAI-compatible TTS and STT; loads models on demand and unloads them when idle                                                         |
| [Audiobook Creator](https://github.com/prakharsr/audiobook-creator)      | 530   | GPL-3.0      | Finds characters and attributes dialogue with an LLM; assigns voices automatically                                                       |

Also checked: Piper (11.3k, MIT, archived; its successor piper1-gpl is GPL-3.0), openedai-speech (archived),
kokoro-tts (~1.9k, MIT, CLI). Storyteller (read-along EPUBs) and pdf-narrator are under 500 stars.

## October recommendations since delivered

Later versions cover several of the original recommendations, including sentence takes, saved
voice blends, M4B and read-along EPUB, per-book batch and resumable exports, local web import,
FB2 and legacy MOBI intake, LAN playback, an opt-in speech API, and Audiobookshelf exports.
The backlog links the remaining ideas to the relevant design and acceptance records.

## November 2026 follow-up

The [NaturalReader playback reference](https://help.naturalreaders.com/en/articles/11511510-voice-and-playback-settings-personal-version)
describes sentence repetition for practice. Its
[display reference](https://help.naturalreaders.com/en/articles/11585617-display-and-reading-appearance-personal-version)
offers multiple methods of visual tracking. TTSNative now supports bounded sentence repetition and
a choice of sentence-and-word, sentence-only or no visual highlighting. Both reuse the local play
queue and measured timings.

[Voice Dream’s feature list](https://www.voicedream.com/features/list) includes a sleep timer and
bookmark navigation. TTSNative offers both, including bookmark notes and export.
[Read Aloud’s reader mode](https://blog.readaloud.app/2026/10/new-in-read-aloud-reader-mode-and.html)
combines a clean reading view with click-to-jump narration. TTSNative can import web pages for
sentence-highlighted reading. [Speechify’s reader](https://speechify.com/text-reader/) informed the
proposals for more precise clutter filtering and optional connected features in the backlog.
