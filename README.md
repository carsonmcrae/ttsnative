<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/webp/ttsnative-banner-dark.webp" />
    <img src="brand/webp/ttsnative-banner.webp" alt="TTSNative: natural text-to-speech. Private, powerful, and local." width="860" />
  </picture>
</p>

<p align="center">
  <a href="https://ttsnative.com/install/"><strong>Get TTSNative for Windows</strong></a> ·
  <a href="https://ttsnative.com/#try"><strong>Try the browser reader</strong></a> ·
  <a href="https://ttsnative.com/features/#demo"><strong>Watch the app demo</strong></a> ·
  <a href="#quick-start"><strong>Install from source</strong></a> ·
  <a href="https://github.com/carsonmcrae/ttsnative/wiki"><strong>User guide</strong></a> ·
  <a href="https://github.com/carsonmcrae/ttsnative/releases/latest"><strong>Latest release</strong></a>
</p>

# TTSNative

**TTSNative is a free, open-source book editor, offline text-to-speech reader and audiobook
creator.** Write a novel in chapters, edit a manuscript in Visual or Markdown mode, listen for
awkward phrasing, then export the book as an EPUB or narrate it as a chaptered M4B audiobook.
You can also read existing PDFs, Word documents and ebooks aloud with synchronized highlighting.

[Install on Windows 11](https://ttsnative.com/install/) or [run from source](#quick-start) on
Windows, macOS or Linux. The installed app runs locally with Kokoro and optional Chatterbox voices.
Writing and narration need no account or subscription. The [quick browser reader](https://ttsnative.com/#try)
is for pasted text. [Compare the editions](https://ttsnative.com/features/#choose).

[Write and proofread a book](#book-writing-and-manuscript-editing) · [Reading and narration](#features) ·
[File formats](#supported-formats) · [Privacy](#privacy) · [Developer setup](#development)

The [latest public release](https://github.com/carsonmcrae/ttsnative/releases/latest) is the
reference for installed features. This README covers the source tree, which can include changes
awaiting release. See the [version history](docs/releases/) for details.

<p align="center">
  <a href="https://github.com/carsonmcrae/ttsnative/actions/workflows/ci.yml"><img src="https://github.com/carsonmcrae/ttsnative/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/carsonmcrae/ttsnative/actions/workflows/codeql.yml"><img src="https://github.com/carsonmcrae/ttsnative/actions/workflows/codeql.yml/badge.svg" alt="CodeQL" /></a>
  <a href="https://www.bestpractices.dev/projects/17365"><img src="https://www.bestpractices.dev/projects/17365/badge" alt="OpenSSF Best Practices" /></a>
  <a href="https://github.com/carsonmcrae/ttsnative/releases/latest"><img src="https://img.shields.io/github/v/release/carsonmcrae/ttsnative" alt="Latest release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
</p>

<p align="center">
  <a href="https://ttsnative.com/features/#overview"><img src="docs/media/ttsnative-promo-poster.webp" alt="TTSNative showcase video: any document, read aloud" width="860" /></a>
  <br />
  <a href="https://ttsnative.com/features/#overview"><strong>▶ Watch the overview (0:45)</strong></a> (the voice-over is spoken by TTSNative)
  · <a href="https://ttsnative.com/features/#demo"><strong>▶ Watch the demo (2:23)</strong></a> (recorded from the running app, with its real narration)
</p>

![The reader narrating a document with the current sentence highlighted](docs/images/reader-light.png)

## Book writing and manuscript editing

[Proofread a paragraph by listening](https://ttsnative.com/blog/read-your-writing-aloud/) or follow the
[full manuscript-to-audiobook workflow](https://ttsnative.com/blog/tts-for-writers/).

1. **Draft and organize chapters.** Start in [Writing desk](docs/guides/writing-desk.md).
   Add a title and author, write in the visual editor or edit Markdown directly. Open
   [Book Composer](docs/guides/writing-desk.md#work-in-book-composer) to reorder chapters in
   the outline, write in focus mode or find and replace across the manuscript. Replacements
   also affect matching Markdown syntax.
2. **Revise by ear.** Paste a short passage into **Simple TTS** for a quick listen, or use
   **Save and listen** in Writing Desk to proofread a chapter with a local voice. Compare earlier
   drafts in **Version history** and restore a revision without losing
   the newer text. Set up [automatic manuscript backups](docs/guides/data-safety.md#automatic-manuscript-protection)
   to keep a second copy outside the app.
3. **Prepare an ebook or a review copy.** Download the manuscript as Word (DOCX), Markdown,
   EPUB, HTML or plain text. [Check which formatting each format keeps](docs/guides/manuscript-format-fidelity.md).
4. **Produce an audiobook.** Choose **Open reading copy** to put a snapshot of the saved revision
   in the Library. Assign character voices, adjust pronunciations and pauses, then export M4B,
   MP3 or WAV. Further manuscript edits leave that reading copy unchanged. Create a new copy
   when the next draft is ready.

## Features

- **[Simple TTS](docs/guides/writing-desk.md#listen-with-simple-tts)** — paste a passage to listen without adding it to the Library.
  [Version 2.7.0](docs/releases/2.7.0.md) shows Chatterbox startup stages and lets you keep the model loaded longer between readings.
- **Reader** — PDF, DOCX, EPUB, MOBI, FB2, HTML, Markdown, TXT, a web page by its address or pasted text
  (with optional speech marks such as `{pause 2s}`). Sentence-by-sentence read-along, chapter and page
  navigation, resume where you left off, keyboard shortcuts and lock-screen media controls.
  Starting in 2.6.0, [Immersive Reading Mode](docs/wiki/Reading-Documents.md#immersive-reading-mode)
  gives the book a centered reading column and keeps narration running as you switch views.
  Starting in 2.10.0, [Proofread](docs/wiki/Proofreading.md) lets you correct a
  sentence while listening, hear it again and export your revised text.
- **Study and listening aids** — search inside a document, bookmarks with notes (exported as Markdown), a
  sleep timer, adjustable text size, spacing and typeface, a searchable and sortable library, and a fix for
  chapters that start in the wrong place.
- **A library you can organise** — folders, collections, favorites, genres, types and tags, filters and
  bulk actions. Explore offers 26 public-domain books, including the World English Bible and six
  titles with a curated multi-voice cast. In the Windows app, enable Included books in Settings
  and download a title to read or listen offline.
- **Characters and effects** — select text to read it in another voice or accent, as a loudspeaker
  announcement, a phone call or a radio broadcast, give each character a voice (reusable cast presets), or
  choose one voice for all dialogue while the narration keeps yours; exports sound the same. Blend built-in
  voices into new ones.
- **Background music and an audio mixer** — seventeen free tracks (ambient, fantasy, cinematic, lo-fi, focus and
  nature) play quietly under the narration when you turn them on, never by themselves; the narration and the
  music each have their own volume.
- **Sound effects (optional, off by default)** — a Sounds tab suggests a few effects where a chapter
  describes a sound, for you to preview, accept or dismiss, or add your own from a bundled library;
  they play beside the narration with their own volume. Found with word rules on your computer, not a
  language model.
- **Pronunciation dictionary** — teach every voice how to say character names and unusual words, by
  spelling, by picking the vowel you hear or with IPA; only the
  sentences that contain a changed word are regenerated.
- **Reads while it generates audio** — TTSNative generates and caches the next few sentences as you
  listen, so you can start a long book without rendering the whole file first.
  See the [measured timings and test hardware](docs/guides/performance.md).
- **54 natural voices** (Kokoro-82M) across English (US/UK), Spanish, French, Hindi, Italian, Portuguese,
  Japanese and Mandarin, with quality grades and side-by-side comparison on your own passage.
  Star favorites on this device. The optional Piper pack adds Kristin and Norman for US English.
- **Voice Studio (optional)** — create a voice from a 10–20 second recording or an existing clip, or record a
  guided studio session (lossless, resumable, a foundation passage and about 15 suggested passages with reading
  hints, an early version after about a minute) that the app builds into your most faithful voice, with its own
  speaking styles for questions, dialogue and lively lines, and switches back if a rebuild sounds worse. Takes you can play back, checks that explain what went wrong
  (completeness and background noise as advice), explicit consent, a delivery setting, sharing as a `.ttsvoice`
  file and one-click permanent deletion.
- **Export** — WAV, MP3, M4B audiobooks with chapters and a cover, or read-along EPUB 3; the whole document or
  selected chapters, one file or one per chapter, with optional sentence-timed subtitles (SRT). Long exports
  pause, resume and survive a restart, and can be sent to your Audiobookshelf server.
- **Search and help** — use the first-run walkthrough or open Help & Tutorials for local guides.
  Press **Ctrl+K** (**Cmd+K** on Mac) to search installed voices, document text, bookmarks, settings, and help.
  The [public guides](https://ttsnative.com/guides/) cover released workflows.
- **Private by design** — reading and narration run on your computer. TTSNative listens on `127.0.0.1`
  by default and reads aloud offline after setup. The optional
  [writing assistant](docs/guides/writing-desk.md#use-ttsnative-assistant) can use Ollama or a
  compatible model endpoint you choose. A hosted model receives the chat context and excerpts you
  share with it.
- **Local agent skill** — let an assistant on this computer open a document, request narration with
  sentence highlighting, or export an audiobook through the existing app. The free, portable
  [TTSNative reader skill](integrations/agent-skills/ttsnative-reader/) needs a local execution
  environment and Node.js; browser autoplay may require a Play click. See the
  [agent guide](docs/guides/agent-skill.md) for setup and supported builds. Builds with the native
  operation catalog also support [local MCP, CLI, and HTTP automation](docs/guides/agent-automation.md).
- **Phones and tablets (optional)** — pair a phone on the same Wi-Fi to read and listen from it; the computer
  does the reading, and voices are created on the computer
  ([what works where](docs/wiki/What-Works-Where.md)).
- Light and dark themes, high contrast, wider letter spacing, responsive layout for phones and tablets,
  accessible controls (WCAG 2.2 AA target, axe-checked).

## Quick start

**Windows 11 (x64):** [get the app from the Microsoft Store or download the direct installer](https://ttsnative.com/install/).
Both include the default voices for offline reading and your data stays in your user folder. The Store
updates its copy. The direct installer can trigger a Windows SmartScreen warning, and updates are
verified by the app. See the [Windows app guide](docs/wiki/Windows-App.md) or find an
[earlier installer and recovery steps](docs/wiki/Windows-App.md#return-to-an-earlier-version).
Check [version-specific compatibility](docs/guides/windows-version-compatibility.md) before opening
a library with an earlier app.

**From source** (Windows, Apple Silicon with macOS 14 or later, and Linux): you need **Node.js 22.22 or newer** and Git. The first run installs the rest inside this folder.

```bash
git clone https://github.com/carsonmcrae/ttsnative.git
cd ttsnative
npm ci
npm run dev
```

The first `npm run dev` uses your own [uv](https://docs.astral.sh/uv/) if it is version 0.9 or newer, and
otherwise downloads a checksum-verified copy. uv installs Python 3.12 and the locked dependencies into `.tools/` and `apps/server/.venv`, then downloads the
Kokoro voice model (~340 MB, SHA-256 verified). Later starts take a few seconds. Your browser opens at
`http://127.0.0.1:5173`. Press **Ctrl+C** to stop.

Before removing a source checkout, [back up your library and manuscripts](docs/guides/data-safety.md) outside the folder. To use an earlier
official tag, follow the [separate source checkout steps](docs/wiki/Installation.md#run-an-earlier-release-from-source).

## Requirements

|         | Basic reader (Kokoro)                                                                                    | Voice cloning (Chatterbox, optional)                                           |
| ------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Disk    | ~0.7 GB from source (runtime + model); Windows app: about 1.5 GB free to install, about 600 MB installed | +8 GB with NVIDIA CUDA (measured); about +4.5 GB CPU-only (estimated)          |
| Memory  | ~1 GB while speaking                                                                                     | 4 GB+ RAM; 4 GB+ VRAM with a GPU                                               |
| GPU     | Optional NVIDIA CUDA on compatible Windows x64 PCs                                                       | Optional NVIDIA CUDA on Windows and Linux. The Apple Silicon install uses CPU. |
| Network | Source setup or optional CUDA download. The Windows app includes the default CPU model.                  | One-time download from Settings                                                |

See the [engine performance guide](docs/guides/engine-performance.md) for driver requirements and measurement results.

## Supported formats

| Format        | Notes                                                                                                                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PDF           | Text PDFs with chapter or page navigation and automatic cleanup. Install optional [Tesseract OCR](docs/wiki/Reading-Documents.md#scanned-pdfs) on the host computer to recognize scanned pages. |
| DOCX          | Headings become chapters; tables are read row by row. Macros and embedded objects are ignored.                                                                                                  |
| EPUB 2/3      | Chapters from the table of contents. Scripts and styles are ignored.                                                                                                                            |
| Markdown, TXT | Headings / "Chapter N" lines become sections; UTF-8, UTF-16 and Windows-1252 text.                                                                                                              |
| MOBI          | Kindle MOBI (PalmDOC). DRM-protected books are refused, never unlocked; KF8/AZW3 isn't supported yet.                                                                                           |
| FB2           | FictionBook, also zipped (`.fb2.zip`); sections, authors and footnotes.                                                                                                                         |
| HTML, web     | Saved pages, or a public page by its address: the main text only, without menus, scripts or hidden parts.                                                                                       |

The app warns when a file exceeds 25 MB. On the host computer you can confirm a file with more
than two million characters or choose sections of a large EPUB. See the
[processing limits and settings](docs/wiki/Reading-Documents.md#limits) for extracted text, PDF pages,
and other restrictions.

## Platforms

| Platform                | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Windows 11, Windows app | [Published](https://ttsnative.com/install/) since 2.1.0. Every change to it is built and tested by CI on GitHub's Windows Server 2025 runners: an installer smoke test (silent install, real speech, an MP3 export, every page), data kept across a close and a crash, and the update path (a bad signature or broken download refused, a verified update installed). The interactive installer and SmartScreen prompt are checked by hand before each major or minor release ([details](docs/guides/windows-app-testing.md)). |
| Windows, macOS, Linux   | From source. Server unit and API tests run in CI on Ubuntu 24.04, Windows Server 2025 and macOS 15; web tests and the Playwright journeys on Ubuntu. The full app was not manually tested on macOS or Linux.                                                                                                                                                                                                                                                                                                                   |
| Chrome / Edge, Firefox  | ✅ End-to-end tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Safari                  | Tested with Playwright's WebKit build; not verified on real Apple hardware                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Phones                  | Layout and playback tested with Pixel 7 and iPhone 13 emulation; see [LAN access](docs/guides/lan-access.md) to try it on a real phone and [what works where](docs/wiki/What-Works-Where.md)                                                                                                                                                                                                                                                                                                                                   |

## Voices and models

| Engine                                                                                                                                    | What it does                                                                                                                                          | Licences                     |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) in the ONNX version by [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) | Default. 54 built-in voices, adjustable pace, fast on any modern CPU.                                                                                 | Weights Apache-2.0, code MIT |
| [Chatterbox Turbo](https://github.com/resemble-ai/chatterbox)                                                                             | Optional. Zero-shot voice cloning from a short reference recording. Installed from **Settings → Engines & models** into its own isolated environment. | Code and weights MIT         |
| [Piper Kristin and Norman](https://brycebeattie.com/files/tts/)                                                                           | Optional US English reading voices. Download them together from **Settings → Engines & models**, then use them offline for reading and exports.       | Public-domain voice models   |

### How custom voices work

Chatterbox copies a voice at the moment it speaks from a **reference**: it takes the voice's sound from
roughly the first 10 seconds and its speaking style from the first 15, so a clean recording matters more
than a long one. A **quick voice** uses one 10–20 second clip. A **studio voice** comes from a longer guided
session: the app averages the speaker across the takes, builds the voice from the take you choose by ear
and gives each speaking style three takes of its own. No model is trained to build it, so the session asks
only for what the voice uses and stops when more passages wouldn't change it; measured, a complete session
scores the same as an early one built from about a dozen takes
([studio voice audit](docs/research/studio-voice-audit.md)). A studio voice can optionally be
**fine-tuned** on its takes afterwards (experimental; a few minutes on an NVIDIA GPU); in a blind test it
didn't sound clearly better, so you keep the result only if you prefer it by ear. Recordings are stored only on this computer. You must confirm the voice
is yours or that the speaker gave permission; generated audio carries Resemble AI's inaudible Perth
watermark.

## Documentation

- **[User guide (wiki)](https://github.com/carsonmcrae/ttsnative/wiki)**: installation, the Windows app, reading documents, voices, Voice
  Studio, exporting, settings, phones, [what works where](docs/wiki/What-Works-Where.md), keyboard shortcuts,
  troubleshooting and FAQ.
- **Reference ([docs/](docs/))**: [architecture](docs/architecture/overview.md),
  [configuration](docs/guides/configuration.md), [security](docs/security/threat-model.md),
  [testing](docs/guides/testing.md), [releases](docs/guides/release-process.md), the
  [Windows app and updates](docs/architecture/desktop-and-releases.md),
  [the website's domain](docs/guides/custom-domain.md) and the optional
  [local speech API](docs/guides/local-speech-api.md) for other programs on your computer.
- **[Release notes](docs/releases/)**, **[changelog](CHANGELOG.md)** and
  **[releases](https://github.com/carsonmcrae/ttsnative/releases)**: every release has plain-language notes
  (also in the app and on the website), a developer changelog, checksums, SBOMs and signed build provenance.

## Privacy

The installed app keeps manuscripts, recordings and generated audio on your computer. Its
default data folder is `data/` for source installs and `%LOCALAPPDATA%\com.ttsnative.desktop\data`
for Windows installs. It does not collect usage analytics. Once the voices are installed,
you can write, edit, read aloud and export offline.

Network activity includes setup and model downloads, optional web imports, paired devices,
Audiobookshelf uploads and update checks. Windows checks GitHub Releases up to twice a day
unless you turn that off. If you connect a hosted writing assistant, the provider receives
the context and text you share. The website's browser reader uses your browser's speech
service, which can be online. See [SECURITY.md](SECURITY.md) and the
[threat model](docs/security/threat-model.md).

## Screenshots

| Library                                 | Voice library                         |
| --------------------------------------- | ------------------------------------- |
| ![Library](docs/images/library.png)     | ![Voices](docs/images/voices.png)     |
| **Voice Studio**                        | **Settings**                          |
| ![Voice Studio](docs/images/studio.png) | ![Settings](docs/images/settings.png) |

<p align="center"><img src="docs/images/mobile-reader.png" alt="The reader on a phone in dark mode" width="280" /></p>

## How it works

A React + TypeScript app talks to one local FastAPI service. Documents are parsed in a sandboxed
subprocess and split into sentences; each sentence is synthesised on demand, cached by content hash and
streamed to the browser, which plays it and highlights the matching text. The Windows app is a small
window around the same UI and server, with its own Python and the default voice model bundled; paired
phones use the same server over the home network. Details:
[architecture](docs/architecture/overview.md) · [decisions](docs/architecture/decisions.md) ·
[open-source evaluation](docs/research/open-source-evaluation.md) · [legacy audit](docs/architecture/legacy-audit.md).

## Development

| Command                                        | Purpose                                                   |
| ---------------------------------------------- | --------------------------------------------------------- |
| `npm run dev`                                  | Start API + UI with hot reload                            |
| `npm run start`                                | Production-style: one process serves the built UI and API |
| `npm run check`                                | Format, lint, types, API contract, tests, build           |
| `npm run test` · `test:inference` · `test:e2e` | Unit tests · real-model tests · Playwright journeys       |
| `npm run doctor`                               | Diagnose the environment                                  |
| `npm run security` · `npm run licenses`        | Dependency audits · licence inventory                     |
| `npm run media:demo` · `media:promo`           | Re-record the demo video · re-render the showcase video   |
| `npm run change -- <bump>`                     | Start the change file every pull request needs            |
| `npm run release:status` · `release:prepare`   | Next version from the change files · prepare a release    |
| `npm run release:gate -- X.Y.Z`                | Whether a commit passes the release readiness gate        |
| `npm run desktop:build`                        | Build the Windows installer (needs Rust + MSVC)           |

See [CONTRIBUTING.md](CONTRIBUTING.md), [AGENTS.md](AGENTS.md), [testing](docs/guides/testing.md),
[configuration](docs/guides/configuration.md), [performance](docs/guides/performance.md) and
[troubleshooting](docs/guides/troubleshooting.md).

## Community

- [Contributing](CONTRIBUTING.md): how to set up, test and propose changes.
- [Code of conduct](CODE_OF_CONDUCT.md) and [getting help](SUPPORT.md): questions go to
  [Discussions](https://github.com/carsonmcrae/ttsnative/discussions), bugs to [Issues](https://github.com/carsonmcrae/ttsnative/issues/new/choose).
- [Security policy](SECURITY.md): report vulnerabilities privately, never in a public issue.

## Roadmap

See the [TTSNative backlog](docs/backlog.md) for deferred features, known gaps, and verification
still needed.

## Responsible use

TTSNative is general-purpose software that you run on your own computer. You decide what it reads,
whose voice it copies and what you do with the audio, so that's your responsibility:

- **Voices.** Only clone your own voice, or one whose owner has given you explicit permission (for a
  child, their parent or guardian; for someone who has died, their estate). Voice Studio asks you to
  confirm this before it creates a voice.
- **Content.** Make sure you have the right to use the documents you load and to share or publish the
  audio you make from them. Listening privately to your own documents is what the app is for.
- **No impersonation or deception.** Don't use TTSNative to impersonate anyone, to pass generated speech
  off as a real recording of someone, for fraud, or in any way that breaks the law or other people's
  rights (including their rights over their voice and likeness). The project doesn't authorise or
  endorse such uses.

TTSNative is provided under the MIT License "as is", without warranty of any kind; see [LICENSE](LICENSE).
This section explains how the software is meant to be used; it doesn't add terms to the licence. To
report misuse the project can act on, such as a release, fork or website using TTSNative's name to
deceive people, use [GitHub's private reporting](https://github.com/carsonmcrae/ttsnative/security/advisories/new).

## Licence and credits

TTSNative is created and maintained by **Carson McRae** and released under the MIT License — see
[LICENSE](LICENSE). Model weights and dependencies have their own licences; see the
[licence inventory](docs/security/license-inventory.md).

**Using or forking this project?** The licence asks one thing: keep the copyright notice in LICENSE. A
credit line such as "Based on [TTSNative](https://github.com/carsonmcrae/ttsnative) by Carson
McRae (MIT)" is appreciated. [ATTRIBUTION.md](ATTRIBUTION.md) explains what is required and what is
only asked, and [CITATION.cff](CITATION.cff) gives the citation.

Built on the work of:

- [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad (Apache-2.0); its training data includes
  CC-BY material from the Koniwa (CC BY 3.0) and SIWIS (CC BY 4.0) corpora.
- [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) by thewh1teagle (MIT): the ONNX version of
  Kokoro and parts of the code that runs it.
- [Chatterbox](https://github.com/resemble-ai/chatterbox) by Resemble AI (MIT).
- [Kristin and Norman](https://brycebeattie.com/files/tts/) by Bryce Beattie, public-domain Piper
  voice models trained on [LibriVox recordings](https://librivox.org/pages/public-domain/).
- Voice Studio's noise reduction follows the spectral gating approach of
  [noisereduce](https://github.com/timsainb/noisereduce) by Tim Sainburg (MIT), re-implemented in NumPy.
- [espeak-ng](https://github.com/espeak-ng/espeak-ng) (GPL-3.0) for phonemisation, installed as a dependency.
- [PDFium](https://pdfium.googlesource.com/pdfium/) via pypdfium2, [python-docx](https://github.com/python-openxml/python-docx),
  [FastAPI](https://fastapi.tiangolo.com), [React](https://react.dev), [Radix UI](https://www.radix-ui.com),
  [Tailwind CSS](https://tailwindcss.com), [Lucide](https://lucide.dev), and the Inter and Literata typefaces (OFL).
- Sample text: "A Scandal in Bohemia" by Arthur Conan Doyle (public domain).
- Videos: see [docs/media/README.md](docs/media/README.md) for how they were made and what is in them.
