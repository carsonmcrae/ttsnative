# Settings and models

Choose a category from the left side of **Settings**, or use the **Settings section** chooser on a
phone or tablet. Each category has its own address. Use Back or Forward to revisit a category.
The page’s **Restore defaults…** action restores both appearance on this device and the shared
playback preferences after confirmation. Your library, models, custom entries, included books,
integrations, and networking settings stay in place.

## Appearance

Choose **System** to follow your device’s light or dark setting. Pick a neutral, Paper, Sepia,
Night, or high-contrast theme, or try **Blush Pink**, **Sage Green**, **Sky Blue**, **Lavender**,
**Forest Green**, **Ocean Blue**, or **Peach Sunset**. Each theme applies to the Library, player,
Reader, Writing Desk, and Voice Studio. **Custom** combines a base palette with an accent color.
Use **Contrast → High** to strengthen outlines and highlights in any palette. **Standard** follows
your system’s contrast setting.

Open **Background design** to preview a grid, dots, graph paper, notebook ruling, linen, or a
geometric pattern. Choose **Pattern intensity** and **Pattern spacing** to adjust the effect.
The design stays selected when you change themes. Reading and writing use solid document surfaces.
Choose **Solid** to return to a plain canvas.

Expand **Reading appearance** to preview changes to typography, spacing, and [page layout](Reading-Documents#reading-text).
Use **Playback highlighting** to choose sentence and timed words, sentence alone, or off.
Expand **Writing Desk appearance** to personalize the editor’s page, typeface, size, and spacing.
These controls affect display. Your manuscript keeps its formatting when you export it.

Each browser and Windows app profile remembers its own settings. **Restore appearance defaults**
resets the theme, background design, contrast, zoom, and device-wide reading and writing appearance. In the Windows app,
**App zoom** changes the interface size and reflows the layout. Use **Ctrl+plus** or **Ctrl+minus**
to change it and **Ctrl+0** to return to 100%. Browsers have their own zoom controls.

## Playback

The local server shares reading voice, speeds, export format and follow-along preferences with
every browser that opens the app. **Play each sentence** plays a sentence one, two, three or five
times during the current window’s listening session. **Restore playback defaults** resets those
preferences and returns repetition to once per sentence.

| Setting                          | What it does                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **Default voice**                | The reading voice. Voices whose engine isn't installed are listed as "(not installed)".                      |
| **Playback speed**               | How fast audio plays, from 0.75× to 2×; pitch is preserved.                                                  |
| **Speaking pace**                | How quickly the voice itself speaks (Kokoro voices), 0.70× to 1.40×. New audio is generated when it changes. |
| **Export format**                | **MP3 (smaller)** or **WAV (lossless)**, the starting choice in the export dialog.                           |
| **Follow along while listening** | Keeps the sentence being spoken in view.                                                                     |

[Reading Documents](Reading-Documents#playback-speed-and-speaking-pace) explains speed and pace in
more detail.

## Pronunciation

Teach every voice how to say a word: enter the **Word or name** as it is written and how to **Say it
as**, written the way it sounds, with no phonetic symbols (gnocchi → NYOH-kee, quinoa → KEEN-wah,
Nguyen → Win, "Dr." → "Doctor"). Join syllables with hyphens and put the stressed one in capitals; it
is read as one word, never spelled out. **Hear as written** and **Hear respelling** play the word and
the respelling side by side in the current reading voice before you save. Words match whole words in
any letter case; tick **Only when the letter case matches** for words such as "US".

If no spelling comes out right, open **Choose the exact sounds** to change a vowel from a list or to type
IPA such as /doʊv/. Built-in voices say those sounds exactly; cloned and designed voices read the
spelling shown in **Say it as**, with others to choose from
([how it works](Pronunciation#choosing-the-exact-sounds)).

Your documents' text never changes, only what is spoken. Rules apply to reading and exports, and
rules for all documents to voice previews and the [local speech API](#local-speech-api) too; only
the sentences that contain a changed word are generated again. Words added here apply to **All
documents**. To fix a word in one document only, select it in the reader and choose **Fix
pronunciation** (see [Pronunciation](Pronunciation#fixing-a-word-while-reading)). The list
supports searching the original word, respelling, exact sounds, and scope. It shows each rule's scope, **All documents** or **Only in** a document; a document's rule wins over the
one for all documents there, and **Change** can move it to all documents. A document's rules are
deleted with it.

Up to 500 words for all documents, and up to 500 more for each document; rules are plain text, never
patterns. Hearing a word before saving it is limited to 30 previews a minute, of up to 200 characters
each.

## Dialogue recognition

Enter an extra dialogue tag or short phrase per line, such as “glints softly” and “glinted softly”,
and choose **Save dialogue tags**. Add every form you use. TTSNative looks for the exact expression
beside quoted speech and a character's name. Changes apply to your existing documents. Search the
**Saved dialogue tags** list to find, change or remove individual entries. Use **Review
dialogue** in the reader's **Voices & effects** dialog to check and correct individual lines.

## Engines & models

Each speech engine has a panel with its status (**Installed**, **Installing**, **Not installed**,
**Optional** or **Needs attention**), hardware advice, the disk space it uses or needs, and its
licence. Model files are downloaded from pinned sources and verified with SHA-256 before use.

| Engine           | Role                                                                                                                | Licence                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Kokoro           | The default engine: the 54 built-in voices. Starts on CPU, with optional NVIDIA CUDA on compatible Windows x64 PCs. | Apache-2.0 model weights; ONNX export MIT |
| Chatterbox Turbo | Optional voice cloning for [Voice Studio](Voice-Studio). Several GB to download.                                    | MIT (code and weights)                    |

**Performance & hardware acceleration** shows your hardware and where each engine last generated
speech. Choose a processing preference for Kokoro and Chatterbox separately. See the
[engine performance guide](https://github.com/carsonmcrae/ttsnative/blob/main/docs/guides/engine-performance.md)
for available devices and CPU fallback.

- **Install.** The install button names the engine and its download size, for example
  **Install Kokoro**. For Chatterbox Turbo, first choose how to run it (see
  [Voice Studio](Voice-Studio#what-you-need)). A progress bar shows the download, with **Cancel**.
  If a model download is interrupted, retrying resumes it instead of starting again.
- **Remove.** **Remove** deletes the engine's model files and clears the audio cache. Your documents
  and voice recordings are kept, and you can reinstall at any time. Removing Chatterbox Turbo also
  removes its separate environment.
- **Repair.** Before an engine loads its model, every file is checked against its published SHA-256
  checksum (once per file, and again whenever the file changes). If a file is missing, incomplete or
  doesn't match, the engine shows **Needs repair**, names the files, and offers **Repair**: only the
  damaged files are downloaded again, each is verified before it replaces anything, and your
  documents, recordings, voices and other models aren't touched.

You can also install (or repair) the Kokoro model from a terminal with `npm run setup`, and check the
installed Kokoro files against their checksums with:

```bash
node scripts/uv-run.mjs run --frozen --project apps/server ltts models verify kokoro
```

## Storage

Storage shows the path of your data folder (on the computer only; a phone sees the sizes) and how much
space is used by **Voice models**,
**Audio cache**, **Voice recordings**, **Exports** and the **Library database**, plus the free space on
that disk.

The audio cache holds generated speech so that sentences you've heard play instantly next time. It has
a limit (2 GB by default, `LTTS_AUDIO_CACHE_MAX_MB`); older audio is removed automatically when it's
full. **Clear audio cache** deletes all generated audio after you confirm. Documents, voices and models
are kept, and audio is generated again as you listen.

## Included books

Use **Show included books** to show or hide the public-domain collection in **Explore**. Books you
have already opened stay in your library. The section shows how many EPUBs come with the app, how
much space cached downloads use, and how many included books are in your library with the total size
of their saved EPUBs. **Remove book downloads** clears the download cache and keeps library copies
and personal data. Use the book's options in **My library** to remove one cached download or
permanently delete its library copy. **Storage** lists reading text and saved originals separately
from the database's other data and reusable space. Generated narration has its own cache. Manage
downloads and library removal on the computer running TTSNative. See
[Included books](Reading-Documents#included-books).

## Phones and tablets

**LAN mode**, off until you switch it on, lets phones and tablets on the same Wi-Fi read and listen.
The section says what a paired device can and can't do before the switch, then shows the address to
open, a QR code and a one-time pairing code, the paired devices (each can be removed) and **Turn off
LAN mode**. It turns itself off when TTSNative restarts. See [Other Devices](Other-Devices).

## Local speech API

For advanced users: an optional, OpenAI-compatible endpoint (`/v1/audio/speech`) that lets
scripts, screen readers and home automation on this computer read text aloud with TTSNative
voices. It is **off** until you open **Speech API settings** and switch it on, and programs need a
token, which is shown once (only a fingerprint of it is kept). Custom voices can't be used until
you allow each one, web pages can never call it, and other devices are refused unless you allow
them (which only matters while LAN mode or network mode is on). OpenAI's voice names (`alloy`,
`nova`…) work too, each reading with a built-in Kokoro voice. The section shows the exact address
programs use, `http://127.0.0.1:<port>/v1` with TTSNative's own port (under `npm run dev`, not the
one in your browser's address bar), and warns you when TTSNative has moved to another port since a
program last used it, as it does when its usual port is busy at startup. It also shows when the API
was last used, and the sidebar shows **Speech API in use** while a program is using it. See the
[local speech API guide](https://github.com/carsonmcrae/ttsnative/blob/main/docs/guides/local-speech-api.md)
for examples (curl, Python, the OpenAI SDK), the voice names, limits and how it is protected.

## Privacy

A summary of how the app treats your data: no accounts, analytics or telemetry; documents, recordings
and generated audio stay on this computer; the only network requests are model downloads you start
yourself, web pages you choose to import, books you send to your own Audiobookshelf and, in the
Windows app, a check for new TTSNative versions on GitHub (which you can turn off under **About**);
everything works offline once models are installed. While LAN mode is on, a **LAN mode is on**
warning appears here, and if the server was started in network mode, a **Network access is on**
warning (see [Other Devices](Other-Devices)).

## About

**About & diagnostics** lists the app and server versions, the Python runtime, your system (platform,
CPU count and RAM), the GPU (or "None detected (CPU mode)"), who made the app and its licence, with a
link to the source code and how to credit the project.

On the computer running TTSNative, **View activity log** shows recent model downloads, voice jobs
and exports, with their current status, time and any error code. Voice Designer setup has the same
button. The activity view omits document titles and voice descriptions. In the Windows app,
**Open log folder** includes the server log. When running from source, look for `[api]` in the
terminal and `[TTSNative]` engine setup messages in the browser's developer console.

**Version** shows whether this is a stable release or a development build. In the
[Windows app](Windows-App) you can **Check for updates**, turn automatic checks on or off, and open
the data folder, the log folder and the third-party notices. From source, it says that the app updates
when you pull new code. **What's new** and **Release history** show the notes of every version, one
version at a time with **Older** and **Newer**, also offline; the version at the bottom of the sidebar
leads here.

**Copy diagnostics** copies shareable versions, platform, memory, GPUs, ONNX Runtime providers,
disk use and whether network access is on. Review the details before pasting them into a public bug
report.

## Configuration

The defaults work out of the box. Server settings can be changed with environment variables, or by
copying
[`.env.example`](https://github.com/carsonmcrae/ttsnative/blob/main/.env.example) to `.env`
in the project folder. Some commonly changed ones:

| Variable                          | Default         | Purpose                                               |
| --------------------------------- | --------------- | ----------------------------------------------------- |
| `LTTS_DATA_DIR`                   | `./data`        | Library database, audio cache, recordings and exports |
| `LTTS_MODELS_DIR`                 | `<data>/models` | Verified model files                                  |
| `LTTS_AUDIO_CACHE_MAX_MB`         | 2048            | Audio cache size                                      |
| `LTTS_MAX_UPLOAD_MB`              | 25              | Largest accepted document                             |
| `LTTS_MAX_DOCUMENTS`              | 500             | Library size                                          |
| `LTTS_WARM_UP_ENGINES`            | true            | Load Kokoro at startup for a fast first sentence      |
| `LTTS_CLONE_WORKER_IDLE_UNLOAD_S` | 600             | Free GPU/CPU memory after this many idle seconds      |

The startup scripts read a few more variables: `LTTS_API_PORT` and `LTTS_WEB_PORT` (ports for
`npm run dev`), `LTTS_NO_OPEN=1` (don't open a browser) and `LTTS_SKIP_MODEL_DOWNLOAD=1`. These are
read from the environment of the terminal you start the app from, not from `.env`.

The full list is in the
[configuration guide](https://github.com/carsonmcrae/ttsnative/blob/main/docs/guides/configuration.md).
These variables apply to source installs. The Windows app sets its own settings and ignores `LTTS_*`
variables.
