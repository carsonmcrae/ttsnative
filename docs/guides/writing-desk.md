# Write a manuscript in TTSNative

Open **Writing desk** from the Library or the Documents sidebar. Give the manuscript a title, then write in its first chapter. Add chapters as your draft grows and use the chapter list to change their order. Save before you open a reading copy or download the manuscript.

Use the chapter controls for bold, italic, headings, and lists. You can also type Markdown directly in the chapter.

**Open reading copy** creates a Library document from the saved draft. It has chapter navigation and can be read aloud or given a cast. Editing the manuscript leaves any existing reading copy and its reading position, bookmarks, and cast with that copy.

Use **Export Word** for a title page, chapter headings, page breaks, and formatted prose. **Export Markdown** keeps the original chapter text and markup, including indicators such as a deliberate two-space line break. Saved manuscripts are included in your local checkpoints and portable backups.

## Review Markdown before importing

When you add one Markdown file on the computer running TTSNative, review its reading preview before saving it to the Library. You can edit the Markdown, refresh the preview, and then import it. A line break stays inside its paragraph, and a blank line starts a new paragraph. Playback uses a longer pause between paragraphs.

To revise the Markdown after import, open the Library document’s menu and choose **Edit Markdown source**. Save the result as a revised copy. The original reading document keeps its notes, cast, and progress. For changes to the text in the current reading document, use the reader’s document editor. **Download original** keeps the exact file you provided.

Quick imports, including batches and uploads from a paired device, use the same line-break rules. For Markdown already imported by an older version, reimport the original file when you want to use the new layout.

## Enable the optional local writing assistant

1. Set up Ollama on the computer running TTSNative and choose a local model. [Ollama local setup](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)
2. Disable its cloud features and restart Ollama. TTSNative checks this status before sending a message.
3. Open **Settings → Writing assistant**, enable the assistant, and open it in the bottom corner of the app.
4. Choose a model. Type your request and add an excerpt if you want the assistant to use it. The app sends the chat text and the excerpt you add.
5. Review the reply. Save it as a new Library document or insert it as a new paragraph in the open chapter. Review and save any chapter edits yourself. Clearing the chat removes the temporary conversation from the panel.

Writing desk, Markdown review, and the assistant are available in the installed app and in a browser on the computer running TTSNative.

## Pick optional install components

During interactive Windows setup, choose the optional components you want to review. On first launch TTSNative opens its normal reader and offers your selected components in **Settings → Optional components**. There you can check compatibility and see download sizes before starting each download. The same controls are available any time from Settings. If you use the Microsoft Store, open those controls after the app is installed.

The base install includes the reader and its default Kokoro model so you can read aloud offline. Extra voices, voice cloning, Voice Designer, and compatible NVIDIA acceleration can be added later. The writing assistant works with a separate local Ollama installation.
