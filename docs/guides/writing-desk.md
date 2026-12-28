# Write a manuscript in TTSNative

Open **Writing desk** from the Library or the Documents sidebar. Give the manuscript a title, then write in its first chapter. Add chapters as your draft grows and use the chapter controls to change their order. You can also add the author's name.

Use **Visual** for bold, italic, headings, lists, and other everyday formatting. Switch to **Markdown** to edit the source. If the visual editor cannot preserve the chapter's markup, TTSNative keeps it in Markdown and explains why. The chapter saves after a pause. Wait for the saved status before opening a reading copy or downloading the manuscript.

Open **Settings → Appearance → Writing Desk appearance** to preview the editing canvas. Choose a
page or plain canvas and adjust the typeface, text size, line spacing, and manuscript width.
The app-wide **Paper** theme gives the default canvas a page treatment. Your draft and its export
formatting remain as authored. [Appearance settings](../wiki/Settings-and-Models.md#appearance)

In either editor, press **Tab** to indent and **Shift+Tab** to outdent. Select several lines to indent them together. In the Visual editor, these keys also nest or unnest list items. Press **Escape**, then **Tab** or **Shift+Tab**, to move keyboard focus out of the editor while keeping your changes.

Open **Version history** to compare earlier saved text and restore it as a new revision. If the browser closes before a save completes, reopen that chapter on the same device to review the recovered draft. When a chapter was edited elsewhere, reload the saved revision or review the local draft before trying again.

**Open reading copy** creates a Library document from the saved draft and labels it with the revision. It has chapter navigation and can be read aloud or given a cast. Editing the manuscript leaves any existing reading copy and its reading position, bookmarks, comments, and cast with that copy.

In the reading copy, open **Reading settings** and turn on **Indent paragraphs** to indent the first line of each paragraph. This display preference is saved for that book on the current device.

On the computer running TTSNative, use **Edit text** to override indentation for an individual
paragraph in the reading copy. The choice is saved with that copy. [Paragraph indentation](../wiki/Reading-Documents.md#paragraph-indentation)

Open [Narration rules](../wiki/Reading-Documents.md#narration-rules) under **Reading settings** to
preview a different pace for whole sentences containing bold or italic text, or add time after headings and
paragraphs. Saved rules apply to playback and audio exports of that book.

To set a custom pause, select a sentence in the reading copy, open **Voice and effect**, then choose **Custom duration** under **Pause after it**. Enter 0 to 10 seconds and choose **Apply**. The pause applies to playback and new audio exports of that copy.

Use **Download** to choose Word, Markdown, EPUB, HTML, or plain text. Word includes a title page, chapter headings, and page breaks. Markdown keeps original chapter markup, including two-space hard breaks. HTML can be printed to PDF from your browser. Saved manuscripts and their revision history are included in local checkpoints and portable backups. [Manuscript format fidelity](manuscript-format-fidelity.md)

## Work in Book Composer

From an open manuscript, choose **Open writing workspace** to expand the same draft. You can return to Writing Desk with the current chapter and unsaved edits still in place. Use the chapter outline to navigate and reorder the manuscript. Use **Find and replace** to search or replace text in one chapter or across the manuscript. Replacements apply to the stored Markdown source, including any matching markup. Choose **Details** for manuscript metadata, chapter estimates and writing appearance, or **Focus mode** for more space to write.

In either workspace, choose a **Listening voice** and a **Start preview at** option, then choose **Listen to saved chapter** or **Listen to saved manuscript**. For a particular chapter, use **Chapter to listen to**. If you have edits, **Save and listen** saves them before starting that chapter. Use the player to move through the preview without leaving the editor. The preview follows the saved revision and tells you when the draft is newer. For a cast, narration cues, or a full audiobook, use **Open reading copy** and work in the Library Reader. [Export an audiobook](../wiki/Exporting-Audio.md)

To remove a draft, use the trash button on its Writing Desk card and confirm. This removes the working manuscript and its internal version history. Existing Library reading copies, exports, and external manuscript backups stay available.

After you save, the external backup status shows whether the saved revision has reached your manuscript backup folder. Open **Settings → Backup & recovery → Manuscript protection** to choose that folder, make a manual backup, or recover an earlier revision. [Automatic manuscript protection](data-safety.md#automatic-manuscript-protection)

## Listen with Simple TTS

In **Simple TTS**, place the cursor where you want to listen, then choose **Cursor** or **Current sentence** under **Start reading from**. The progress bar seeks within the current audio, and longer text offers a passage picker. **Save as WAV** queues the selected passage in **Exports** and retains its source text as a Library copy; listening alone does not save a copy.

Starting with 2.9.0, adjust **Narration** in Simple TTS or in the Library's audio mixer. The setting follows you between them on this device. On phones that control volume themselves, use the hardware buttons. If a cloned voice echoes its sample, [try another take](../wiki/Voice-Studio.md#try-another-chatterbox-take) without changing your text.

Simple TTS treats single line breaks as spaces when finding sentences. Use a blank line between paragraphs. Chatterbox prepares one sentence at a time where possible. A sentence over the voice preview limit still needs to be split; Simple TTS prefers a nearby clause break, then a word boundary. Synthesized passages can still have a brief gap while the next audio is prepared.

If Chatterbox times out on an NVIDIA GPU, choose **Retry playback** to try the GPU again. If the problem continues, share the error ID shown with the message and whether you were using Simple TTS or the Library. The matching entry in the host computer's local `error-references.log` distinguishes loading the GPU model from generating speech. You can keep your passage and recordings private.

## Dictate offline

In the Windows x64 app, use **Dictate** in a chapter or in **Simple TTS**. On first use, choose **Download offline dictation** to add the English Whisper.cpp component (about 146 MiB, MIT license). Place the cursor or select the words to replace, speak, then choose **Stop and transcribe**. With the cursor in the editor, **Alt+Shift+D** starts or stops Windows offline dictation. Review the text before saving. Each recording lasts up to 58 seconds. **Cancel dictation** discards the current recording and keeps the text already in the editor.

The local browser can use on-device speech recognition where supported. **Use offline host dictation** uses the verified Whisper component on the same computer. On supported macOS and Linux hosts with compatible development tools already installed, setup can build the pinned Whisper.cpp source. An administrator can also supply a local CLI pinned by SHA-256. [Dictation setup and platform acceptance](dictation-acceptance.md)

Audio and transcripts stay on the computer. If Windows blocks the microphone, allow desktop apps to use it in **Settings → Privacy & security → Microphone**, then retry. For recurring failures, **Report on GitHub** opens a draft with the error ID for you to review.

In offline host dictation, open **Microphone settings** beside **Dictate** to choose an input and select **Test microphone**. The test shows microphone access, which input opened when the browser provides its name, and the audio signal. You can run it before downloading the speech model. If the meter stays still, try another input or check your system sound settings. Your device preference backup includes your input choice. Choose **System default** or another input if you restore to a device that does not have the same microphone.

## Review Markdown before importing

When you add one Markdown file on the computer running TTSNative, review its reading preview before saving it to the Library. You can edit the Markdown, refresh the preview, and then import it. In body text, an ordinary newline, two trailing spaces, or a trailing backslash starts a new line within the same paragraph. A blank line starts a new paragraph and gives playback a longer pause. A wrap inside a heading joins the title on one line unless you use two trailing spaces or a backslash to keep the break.

To revise the Markdown after import, open the Library document’s menu and choose **Edit Markdown source**. Save the result as a revised copy. The original reading document keeps its notes, cast, and progress. For changes to the text in the current reading document, use the reader’s document editor. **Download original** keeps the exact file you provided.

The Markdown review editor uses the same **Tab**, **Shift+Tab**, and **Escape** shortcuts as Writing Desk.

Quick imports, including batches and uploads from a paired device, use the same line-break rules. For Markdown already imported by an older version, reimport the original file when you want to use the new layout.

## Use TTSNative Assistant

Open the assistant bubble in the bottom right on the computer running TTSNative. App commands are ready as soon as chat opens. Try **Create a new book in the writing desk**, **Open the voice library**, or **Find books about lighthouses**. Confirm before creating a manuscript, changing screens, or resuming a book. [Assistant operations and permissions](local-assistant-tools.md)

To add brainstorming, drafting, and revision help, choose **Use a writing model** from the chat.

- **Ollama (recommended)** supports guided installation and model downloads. The official Windows installer opens from the wizard. If Ollama’s cloud features are on, confirm local-only mode, then quit and reopen Ollama from the tray. Review the disk and memory estimates before approving a download.
- **llama.cpp** connects to an offline `llama-server` that you run with a local GGUF model. The runtime guide explains how to prepare it. You manage its model files through the runtime.
- **Custom endpoint** connects to a local server or a hosted service that supports OpenAI-compatible Chat Completions. Enter its **API base URL**, **Model ID**, and an **API key** if required. Choose **Test connection**, then **Use model**. [Runtime setup and endpoint examples](local-model-providers.md#connect-a-custom-endpoint)

The custom connection test sends a sample writing prompt. Review the endpoint before you send your own writing. The service receives the current prompt and the manuscript excerpt you share. To send earlier conversation turns as well, choose **Include recent chat, including earlier local turns**. Ollama models with verified app-tool support can also propose actions. App commands work without a model. To let an external assistant read and change library data, connect its client through the [MCP server or CLI](agent-automation.md).

In **Settings → Writing assistant**, switch models, manage downloads, save or clear chat history on this computer, or hide the launcher.

Writing desk, Markdown review, and the assistant are available in the installed app and in a browser on the computer running TTSNative.

## Pick optional install components

During interactive Windows setup, choose the optional components you want to review. On first launch TTSNative opens its normal reader and offers your selected components in **Settings → Optional components**. There you can check compatibility and see download sizes before starting each download. The same controls are available any time from Settings. If you use the Microsoft Store, open those controls after the app is installed.

The base install includes the reader, its default Kokoro model, and assistant app commands. Extra voices, voice cloning, Voice Designer, compatible NVIDIA acceleration, and a separate local writing runtime can be added later.
