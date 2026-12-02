# Write a manuscript in TTSNative

Open **Writing desk** from the Library or the Documents sidebar. Give the manuscript a title, then write in its first chapter. Add chapters as your draft grows and use the chapter list to change their order. Add an author, subtitle, language, or description in **Manuscript details**.

Use **Visual** for bold, italic, headings, lists, and other everyday formatting. Switch to **Markdown** to edit the source. If the visual editor cannot preserve the chapter's markup, TTSNative keeps it in Markdown and explains why. The chapter saves after a pause. Wait for the saved status before opening a reading copy or downloading the manuscript.

Open **Version history** to compare earlier saved text and restore it as a new revision. If the browser closes before a save completes, reopen that chapter on the same device to review the recovered draft. When a chapter was edited elsewhere, reload the saved revision or review the local draft before trying again.

**Open reading copy** creates a Library document from the saved draft. It has chapter navigation and can be read aloud or given a cast. Editing the manuscript leaves any existing reading copy and its reading position, bookmarks, and cast with that copy.

Use **Download** to choose Word, Markdown, EPUB, HTML, or plain text. Word includes a title page, chapter headings, and page breaks. Markdown keeps original chapter markup, including two-space hard breaks. HTML can be printed to PDF from your browser. Saved manuscripts and their revision history are included in local checkpoints and portable backups. [Manuscript format fidelity](manuscript-format-fidelity.md)

## Review Markdown before importing

When you add one Markdown file on the computer running TTSNative, review its reading preview before saving it to the Library. You can edit the Markdown, refresh the preview, and then import it. A line break stays inside its paragraph, and a blank line starts a new paragraph. Playback uses a longer pause between paragraphs.

To revise the Markdown after import, open the Library document’s menu and choose **Edit Markdown source**. Save the result as a revised copy. The original reading document keeps its notes, cast, and progress. For changes to the text in the current reading document, use the reader’s document editor. **Download original** keeps the exact file you provided.

Quick imports, including batches and uploads from a paired device, use the same line-break rules. For Markdown already imported by an older version, reimport the original file when you want to use the new layout.

## Set up TTSNative Assistant

1. Open the assistant bubble in the bottom right on the computer running TTSNative. If Ollama is missing, choose **Install Ollama** to get the official Windows installer from Ollama. Open it from your browser's downloads, start Ollama after installation, and return to the wizard. The wizard checks for Ollama again automatically.
2. If Ollama's cloud features are on, choose **Use Ollama locally only**, confirm the settings change, then quit and reopen Ollama from its tray icon. TTSNative checks that cloud features are off before each connection.
3. Select an installed model or review the recommended downloads and their storage and memory estimates. A download starts only after you confirm it. The wizard checks that the model answers locally and, for models that support app tools, verifies an actual TTSNative command.
4. Open the chat and try a drafting request. Add the excerpt you want the model to see. To search the app or propose an edit, turn on app actions for that message. Review the exact proposal before approving an edit or another action that changes the app.
5. In **Settings → Writing assistant**, switch models, manage downloads, save or clear chat history on this computer, or hide the launcher. Models that pass the writing check can draft and revise even if they do not pass the tool check. [Assistant operations and permissions](local-assistant-tools.md)

Writing desk, Markdown review, and the assistant are available in the installed app and in a browser on the computer running TTSNative.

## Pick optional install components

During interactive Windows setup, choose the optional components you want to review. On first launch TTSNative opens its normal reader and offers your selected components in **Settings → Optional components**. There you can check compatibility and see download sizes before starting each download. The same controls are available any time from Settings. If you use the Microsoft Store, open those controls after the app is installed.

The base install includes the reader and its default Kokoro model so you can read aloud offline. Extra voices, voice cloning, Voice Designer, and compatible NVIDIA acceleration can be added later. The writing assistant works with a separate local Ollama installation.
