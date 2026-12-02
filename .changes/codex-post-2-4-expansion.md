---
bump: minor
desktop: changed
browser: changed
phone: limited: editing, private comments, media management, backup controls, voice design and job diagnostics stay on the host computer
website: changed
docs: changed
---

## New

- Read a short passage in Simple TTS. Paste text or open a file, preview a voice, and listen without adding a document to your library.
- Edit the reading text in your library, review previous changes, and undo or restore revisions while keeping the imported original.
- Attach private comments to a passage or chapter and jump to their text from the reader.
- Save a text, Markdown or Word copy of a document, or open a print preview to save a PDF.
- Create and verify portable library backups and recover them into a separate folder.
- Import WAV files in Music & sound effects up to the standard WAV size limit, assign them to books or sections, and review audio imports in Storage.
- Install optional Kokoro acceleration on compatible Windows PCs with NVIDIA graphics. TTSNative checks for known card and driver incompatibilities before downloading the runtime.
- Describe an original voice, compare previews, and save it for reading, character casting, and audiobook export. The optional local Voice Designer pack also enables the included Harbor Narrator voice.
- Change the speaker for an individual quote in Review dialogue, keeping the narration and any other speakers in the sentence.

## Improved

- Expand Reading settings when you need it and jump to a character's dialogue or sound-effect placement in the current chapter.
- The bottom player starts at the largest size that fits. Drag down or scroll down over its grip for a smaller player, or close the book and save your current sentence.
- See the book title in the app header while reading, browse music in a larger searchable library, and find bookmark and sound controls more easily.
- Review grouped storage usage, remove eligible files where you find them, and set the generated audio cache limit. Manage backups in their own Settings page or reach them from Storage.
- See which EPUBs count as on-demand downloads and where to find the source files saved with your library copies.
- Follow captioned app walkthroughs in Help, including an example of adding a custom dialogue tag and hearing the assigned voice.
- Choose from two more offline background tracks, Forget Me Not and Garden Breeze and Birds.
- Scan grouped search results without the space below the search box changing. Cancel a voice preview while it prepares or jump from an unavailable voice to its installation options.
- Keep searches visible and expand filters and sorting when needed. Find audiobook jobs and recent manuscript downloads on the Exports page.
- Browse the redesigned Library with a compact Resume section, clearer document cards, and one menu for web and scanned PDF imports.
- Open the TTSNative website from a globe beside the app version, or from the top bar on a narrow screen.
- View recent model downloads, voice jobs and audiobook exports in the activity log under Settings → About. Voice Designer setup links to the same log.

## Fixed

- A development build shows its own notes as preview notes so you can tell which release is installed.
- Changing a bundled book's reading mode keeps the voices and effects you assigned by hand.
- Help guides scroll with the page and open at the top. Scanned PDF review uses the same file picker as other imports.
- Library views, collections and folders share aligned icons, labels, counts and action columns.
- Recognize snarled dialogue and follow speakers through clear action beats, pronouns, and alternating turns when the manuscript provides enough context.
- The page title and transport share a centerline. Player resize and close controls appear on hover or keyboard focus and stay available on touch screens.
- Kokoro's CPU runtime reduces stalls on machines with fewer available cores, and Chatterbox can recover from recognized CUDA driver and kernel incompatibilities when CPU fallback is allowed.
- Voice Designer downloads can follow Hugging Face's documented CDN redirects while still verifying every file against its pinned checksum.

## Technical

- Give the homepage a reader that opens local text files and speaks with on-device system voices.
- Preserve new source bytes, edit history, comments and managed media through SQLite migrations.
- Keep local agent and paired-device capabilities aligned with ownership and privacy boundaries.
- Require installed Windows upgrade and recovery evidence, and publish only the Windows artifacts that passed certification.
- Scan the Rust desktop shell with CodeQL, run advisory OpenSSF Scorecard checks, and restrict release retries to unpublished versions.
- Organize the public site into standalone pages, add a maintainer blog and a theme toggle, and refresh the walkthrough screenshots.
- Add a Support TTSNative section with links to report problems, contribute, and support development through PayPal.
- Display the OpenSSF Best Practices Passing badge on the website and in the repository README.
