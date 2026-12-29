# TTSNative

TTSNative reads documents aloud with natural voices, privately, on your own computer. Add a PDF,
Word document, EPUB, Kindle (MOBI), FB2, HTML, Markdown or text file, a web page or pasted text, or
open one of the 26 included public-domain books, press Play and follow along as each sentence is
highlighted. Optionally, you can create a narration voice from your own recordings: a
short clip for a quick voice, or a guided session for a studio voice.

Reading and narration run on your computer without an account or telemetry. The app listens on
`127.0.0.1` by default and works offline once its voice model is installed. The optional
[writing assistant](../guides/writing-desk.md#use-ttsnative-assistant) can use a local model or a
hosted service you configure. Install the [Windows app](Windows-App) on Windows 11, or run it from
source.

## Watch it

- [Demo video](https://ttsnative.com/features/#demo)
  (2:23): recorded from the running app, with its real narration.
- [Showcase video](https://ttsnative.com/features/#overview)
  (0:45): an overview whose voice-over is spoken by TTSNative.

## Start here

1. [Installation](Installation): requirements, setup from source, and what the first run downloads;
   or [the Windows app](Windows-App): what it includes, where your data is, updates and uninstalling.
2. [Getting Started](Getting-Started): from first launch to hearing narration.
3. [Reading Documents](Reading-Documents): formats, limits, chapters, navigation, the library and the
   included books. [Proofreading](Proofreading) covers sentence corrections, replay and text export,
   and [Pronunciation](Pronunciation) how to fix a name a voice says wrongly.
4. [Background Music](Background-Music) and [Sound Effects](Sound-Effects): optional sound beside the
   narration.
5. [Voices](Voices): the built-in voices, quality grades and comparing them.
6. [Voice Studio](Voice-Studio): create a voice from your own recordings (optional).
7. [Exporting Audio](Exporting-Audio): save narration as MP3, WAV, an M4B audiobook or a read-along
   EPUB.
8. [Settings and Models](Settings-and-Models): preferences, engines, storage and diagnostics.
9. [Keyboard Shortcuts](Keyboard-Shortcuts): listen without the mouse.
10. [Other Devices](Other-Devices): use the app from a phone on your home network.
11. [What Works Where](What-Works-Where): what the Windows app, a browser, a phone and the website can
    each do.
12. [Troubleshooting](Troubleshooting) and [FAQ](FAQ): when something doesn't work.
13. [Privacy and Security](Privacy-and-Security): what stays local and what is downloaded.
14. [Development](Development): a starting point for contributors.

## At a glance

|              |                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------- |
| Reader       | PDF, DOCX, EPUB, MOBI, FB2, HTML, Markdown, TXT, a web page or pasted text; sentence highlighting; chapters; resume |
| Voices       | 54 Kokoro voices in English (US and UK), Spanish, French, Hindi, Italian, Portuguese, Japanese and Mandarin         |
| Voice Studio | Optional Chatterbox Turbo engine; a quick voice or a guided studio session, quality checks, explicit consent        |
| Export       | MP3, WAV, M4B audiobook or read-along EPUB; the whole document, one section or a range; pause and resume            |
| Privacy      | Binds to `127.0.0.1` by default. Your documents and recordings are stored on your computer.                         |
| Requirements | From source: Node.js 22.22 or newer and Git. Windows app: Windows 11 (64-bit), nothing else                         |

## More

- [README](https://github.com/carsonmcrae/ttsnative/blob/main/README.md) and
  [changelog](https://github.com/carsonmcrae/ttsnative/blob/main/CHANGELOG.md)
- [Technical guides](https://github.com/carsonmcrae/ttsnative/tree/main/docs/guides) for
  configuration, testing, performance and troubleshooting
- [Local speech API](https://github.com/carsonmcrae/ttsnative/blob/main/docs/guides/local-speech-api.md):
  let scripts, screen readers and home automation on this computer use your voices (optional, off
  by default)
- [Local agent skill](https://github.com/carsonmcrae/ttsnative/blob/main/docs/guides/agent-skill.md):
  use a local assistant to open or narrate documents and export audiobooks. Needs a supported build
  and an agent with local execution; phone access remains separate.
- Questions: [Discussions](https://github.com/carsonmcrae/ttsnative/discussions/categories/q-a).
  Bugs: [Issues](https://github.com/carsonmcrae/ttsnative/issues).
