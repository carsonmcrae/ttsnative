# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). See [docs/guides/release-process.md](docs/guides/release-process.md).

## [2.13.0] - 2027-01-02

### Added

- When a file contains more than two million characters, you can add it after a warning on your computer. For large EPUBs, you can also pick the sections you want to hear and keep the whole original.

### Fixed

- Bug reports leave the description open for your own words and keep the error ID in diagnostics.

### Technical

- Match each large import decision to the file digest and keep archive and remote safeguards. Local edits and undo can work on books above the import threshold.
- Record Windows 2.12.0 installation, signed update, recovery, packaged app and live website checks.

## [2.12.0] - 2027-01-01

### Added

- See how long an export has been running and how much narration time remains in the current chapter and the whole queue.

### Changed

- The exact sound picker now explains that Chatterbox reads your chosen spelling and cannot read phonetic symbols directly.

### Fixed

- Indented paragraphs now indent each line after a hard return while wrapped lines stay flush with the margin.

### Technical

- Track export timing in memory and expose estimates through the existing read-only queue response.
- Update the locked npm glob matchers and YAML parser, and apply the zbus security backports in the desktop lock.
- Record the public Windows 2.11.0 installation, signed update, library compatibility and website checks.

## [2.11.0] - 2026-12-30

### Added

- Choose exactly how a name or word sounds by picking its vowels from a list, such as “oh, as in go”, or by typing it in the phonetic alphabet (IPA).
- Get spellings to try when a cloned or designed voice says a word wrong, and hear each one as you choose it.
- Set how strongly a fine-tuned voice uses its fine-tune, and turn it down if it sounds overdone.

### Changed

- The app includes fewer outside components, and built-in voices sound the same as before.
- Voice cloning installs fewer components. If you use it, the app will offer to update the voice engine.

### Fixed

- Built-in voices now start when your Windows user name has accented or non-English letters.
- A folder path written in double quotes in the settings file keeps its backslashes on Windows.

### Technical

- Pronunciation rules accept `ipa` beside `sayAs`; engines declare `exactSounds`. `POST /api/pronunciations/sounds` returns a word's sounds and spellings, and `POST /api/pronunciation-preview` accepts `ipa`. Sounds are kept in `pronunciation_sounds`, beside schema 28, so earlier versions still open the library. Dictionaries with sounds use format version 2 (ADR-32, #225).
- Run Kokoro with `engines/kokoro_model.py` (parts ported from `kokoro-onnx`, MIT) and eSpeak NG through `engines/espeak.py`; read settings in `config.py`. Removes `kokoro-onnx`, `phonemizer`, `joblib`, `cloudpickle`, `dlinfo`, `attrs`, `pydantic-settings` and `python-dotenv` (ADR-29).
- Depend on the seven Radix parts in use instead of `radix-ui`, and drop `clsx`: 30 npm packages fewer.
- Voice-cloning worker: 14 unused packages leave the lock, including `pre-commit`, `virtualenv`, `spacy-pkuseg` and `pykakasi`. The lock change means installed copies are offered the in-place update.
- `PATCH /api/voice-profiles/{id}` accepts `fineTuneStrength` (10–100), stored beside the adapter. Older versions ignore it and play at full strength.
- Record two trials with their measurements: narration that continues from the sentences before, not adopted after blind listening (ADR-30), and voice cloning without PyTorch, set aside (ADR-31).
- Record the public Windows 2.10.0 installation, signed update, library compatibility and website checks.

## [2.10.0] - 2026-12-29

### Added

- Choose Proofread on the computer to correct a sentence as you listen, replay the change and export the revised document.
- Select all the documents in your current library view or search results and clear the selection in one step.

### Technical

- Reuse versioned paragraph edits, refresh audio before replay and group large library updates within the server limit.
- Add copy-based passage editing and plain-text export to the iPhone and Android previews and preserve bookmarks across queued writes.
- Check eligibility for focused installed Windows trials against the release diff, schema and prior tagged evidence.
- Keep full server coverage on Linux for presentation-only pull requests, avoid duplicate Mac builds and run the complete browser suite in three parallel groups.
- Record the revised RustSec backport range and outstanding Tauri plugin migration for Scorecard alert #28.
- Make TTSNative’s writing and proofreading workflows easier to find on the website and in the README.
- Add a standalone article with a before-and-after dialogue exercise writers can listen to.
- Record the signed 2.9.0 update, public Windows installation, library compatibility and website checks.
- Generate the web software bill of materials from the tagged production lockfile, resolve the private mobile workspace version and check all production components before publication.

## [2.9.0] - 2026-12-29

### Added

- When running TTSNative on a Mac, choose the manuscript backup folder in a system dialog and save the location when ready.
- Turn background music on or off once and the Library remembers your choice on this device.
- Adjust narration volume directly in Simple TTS and keep the same setting when you return to the Library.

### Changed

- Quiet voices get a gentle lift in playback and new exports while music and sound effect settings stay where you put them.
- Chatterbox takes extra care to avoid repeating your voice sample when a sentence starts with the same words.

### Fixed

- The Direct Windows app retries update checks and downloads after brief connection failures and shows each retry while installing.

### Technical

- Use the host-only folder picker on macOS and protect the whole application bundle from backup writes.
- Keep a continuous later part of suitable voice prompts, check for near copies and retry a copied style with the same speaker and adapter.
- Refresh generated speech when prompt handling or speech levels change and retain original recordings, text and take selections.
- Verify background audio by counting track fades separately from interface and effect sources.
- Stabilize the speech log privacy test with a fixed public error ID and keep private values out of assertion messages.
- Keep the search field focused after a quick chapter or bookmark jump in the iPhone and Android previews.
- Update FastAPI to 0.168.1 in the shared server and refresh the runtime license inventory from #212.
- Update typescript-eslint to 8.76.0 and the React type definitions to 19.3.4 from #211.
- Check the export API and startup cleanup at an actual sentence save while the export is running.
- Update the shared server to Uvicorn 0.57.0 from #205 and refresh the runtime license inventory.
- Update Prettier to 3.10.3 from #201 and #206, along with Vite 8.4.3 and its PostCSS 8.5.35 dependency from #206.
- Pin setup-python 7.1.0, download-artifact 8.0.2 and upload-pages-artifact 5.0.1 from #204.
- Apply the 14-day release age to future Dependabot GitHub Actions version updates and record the maintainer's one-time exception for upload-pages-artifact 5.0.1.
- Bound updater connection and idle times, retry only transient reads and correlate redacted desktop diagnostics with the displayed error ID.
- Record the public 2.8.0 update, Windows installation, library compatibility and website checks.
- Record the Cargo targets affected by Scorecard #28, the zbus security backport and the conditions for closing the alert.
- Add an internal Apple Silicon desktop preview that builds the shared reader and local server and checks bundled speech and export in macOS CI.
- Build internal iPhone and Android reader previews from one offline bundle and check platform coverage on each feature pull request.
- Add local, bounded PDF text extraction to both internal phone previews using iOS PDFKit and the Android 15 or later isolated system PDF renderer. Keep original page numbers, report pages skipped for missing text and let readers retry a failed import without changing the draft. Pass Android import results as data to the bundled reader without embedding document text in JavaScript.
- Let Pro readers in the internal iPhone and Android previews reach every match, bookmark and Markdown chapter and skip between chapters.
- Let the internal Light and Pro readers keep narrating locally when the screen locks. Give listeners system controls, pause on audio interruptions and keep the Pro sleep timer active without the web view.
- Verify the desktop player stays paused while opening the mixer by waiting for its Pause sound to finish.
- Add a separate internal Android App Bundle with Google Play Billing, signed purchase verification, locked dependencies and permission checks. Keep the two offline packages independent of Play.
- Give Firefox a virtual audio output on the Linux browser test runner so scheduled audio can finish on machines without a sound card.

## [2.8.0] - 2026-12-27

### Added

- Try another Chatterbox take for the current passage in Simple TTS or compare and keep takes in the Library player.

### Fixed

- Chatterbox retries speech that directly copies a distinctive stretch of the voice sample.
- Upload failures keep the original error ID, including for individual files in a batch.
- Audiobookshelf asks for a new key when the server address changes.
- Screen readers can identify grouped editing and playback controls and hear updates while a sentence loads.

### Technical

- Check historical paragraph indentation and ignored narration offsets across line breaks.
- Separate preview takes in the audio cache, bound the list of recent alternatives and refresh eligible web, server, Chatterbox and desktop dependencies.
- Record the public 2.7.0 update, clean Windows installation, and website checks.
- Validate schema 28 for the published 2.7.0 installer and check the previous Direct schema before building a candidate.

## [2.7.0] - 2026-12-26

### Added

- See when Chatterbox verifies files, loads the model and generates speech. A timer shows how long you have waited.
- Keep Chatterbox loaded for 30 minutes or an hour between readings in Settings → Engines & models. The default remains ten minutes unless configured otherwise.

### Fixed

- Slow actions show a waiting indicator. Retry failed loads and Simple TTS file imports without reloading the app. If a change may already have been saved, check its result before trying again.

### Technical

- Keep full model integrity verification on every cold start. Only the host can change the idle interval.
- Bound waits for server responses and preserve error IDs without automatically repeating writes.
- Record the public 2.6.1 update, clean Windows installation, and website checks.

## [2.6.1] - 2026-12-24

### Fixed

- Keep the Windows app’s connection library current for app updates and opening local files.
- Simple TTS keeps wrapped sentences together and reads shorter passages with Chatterbox. Playback and preview failures show the original error ID.
- If Chatterbox times out on NVIDIA graphics, you can retry on the GPU without waiting for a second attempt on the CPU.
- Keyboard users can reach the website's Skip to content link in WebKit even when Tab normally skips links.

### Technical

- Update Rustls to 0.23.48 and retain the same Ring provider as the current Tauri updater.
- Update `tauri-plugin-window-state` to 2.5.1 for the upstream fix to restoring maximized windows after a display is disconnected.
- Update the desktop shell to `windows-sys` 0.101.0 and use the byte-sized `DeleteFile` flag required by its Windows bindings.
- Update the web app runtime, editor, and frontend tooling dependencies and regenerate the runtime license inventory.
- Update the FastAPI, Uvicorn, Pydantic Settings, and HTTPX2 test client dependencies and regenerate the runtime license inventory.
- Pin CodeQL initialization, analysis, and Scorecard SARIF upload to CodeQL Action 4.39.7, which fixes GHSA-r4rr-x8p7-qv2x.
- Verify hashes for the complete Pillow backport wheel-builder dependency set on every CI runner.
- Remove the duplicate Pillow wheel files and index from the current source tree. The existing lock still uses the checksummed distribution commit.
- Record the public 2.6.0 Windows update, installer provenance, and website verification.

## [2.6.0] - 2026-12-10

### Added

- Choose Paper, Sepia, Night, a high-contrast theme, or your own color combination for the whole app.
- Personalize the Reader and Writing Desk and save a different reading layout for individual books.
- Connect the writing assistant to a compatible model running on your computer or hosted by a provider you choose.
- Choose **Open writing workspace** in Writing Desk to find and organize chapters, focus on your draft, and listen as you edit.
- Protect saved manuscripts in a folder outside TTSNative, with readable copies you can recover after a reinstall or unwanted edits.
- Read the public-domain World English Bible offline from Explore.
- Remove an individual included book from My Library and get it again from Explore.
- Pick from seven new app-wide color palettes, including Blush Pink, Sage Green, and Ocean Blue.
- Pair any palette with a subtle background pattern while keeping reading and writing surfaces solid.
- Select text within a sentence and leave it out of playback and new audio exports while keeping it visible in the book.
- Open Immersive Reading Mode for a book-like view with adjustable reading zoom that keeps your place and narration as you switch views.
- Choose Off, Minimal for operation results, or Full for interface sounds. All three presets include a separate volume control and 12 previews on each device.
- Choose which paragraphs start with an indent when you edit reading text, or let them follow the book setting.
- Choose per book whether to read running headers, footers and page numbers identified in PDFs, authored Word headers and footers, or explicitly marked page text in digital publications. Add missed PDF lines when page-edge layout is available.
- Indent the first line of each paragraph from a book's Reading settings.
- Preview and save narration rules for each book to adjust the pace of sentences with bold or italic text and add pauses after paragraphs or headings in playback and audio exports.
- Download previous Windows installers from the website and find safe rollback instructions under Settings → About in the directly installed app.
- Create a verified library backup with exports before starting an update from the direct Windows app.
- Delete a manuscript from Writing Desk without removing its independent reading copies, exports, or external backups.
- Listen to saved writing in either workspace and choose a voice and a starting point.
- Start Simple TTS from the beginning, the cursor, or the current sentence, and move through the audio while it plays.
- Save Simple TTS audio as a WAV from Exports, with a text copy retained in your Library.

### Changed

- Give your connected assistant access to the specific library and writing actions you choose.
- See more accurate descriptions of several built-in narration effects when choosing sounds for a book.
- Preview all 12 interface sounds and hear distinct feedback for completed or failed actions without cutting off cues during rapid interactions.
- Find the Microsoft Store, Windows installer, and source setup routes from the website even when a direct download is unavailable.
- Start narration sooner when its audio is ready and an audiobook export is running.
- The writing workspace gives your draft more room, keeps the chapter outline close, and lets you open details as needed.
- In the writing workspace, the editor fills the chapter panel by default, and the title lines up with the left edge of the divider.
- Manuscript protection protects more recovery points after large edits and retries unfinished backups when you reopen the app.
- In Windows backup settings, you can choose a destination folder and see how much space your listed manuscript backups use.
- Listening again to the same unchanged chapter can reuse its preview and keep the Library tidier.
- Remove an included book's download from My Library and keep your place, bookmarks, edits, and library organization.
- See how much space reading text, saved originals, and downloadable copies use.
- Download the World English Bible on demand and find chapters with the Contents filter.
- Sort large libraries by title faster, including when titles break ties in author order.
- Return search results faster when many sentences in a document match.
- Reduce the time spent preparing built-in voices for playback and exports.
- Open and filter large libraries faster by reusing the date format across cards.
- Keep long chapters more responsive while the reader highlights the words being spoken.
- Use less memory when searching long documents and moving quickly between chapters.
- Show matching documents sooner when filtering a large library.
- Find guides for offline text-to-speech, reading PDFs aloud, and making audiobooks directly from the homepage.
- Open the free browser reader or the Windows installer page directly from the homepage.
- Learn to resume an EPUB, check a scanned PDF, or export a PDF to MP3 from the public guides.
- Compare the public browser reader, the Windows app, and source setup, with a short way to check offline narration for yourself.
- Find the Windows download and follow a chaptered EPUB-to-M4B export from the public guides.

### Fixed

- See how much space included books use in your library, in downloads, and in the installation.
- See which contrast option is selected when Windows high contrast replaces the app's colors.
- Text ignored in narration stays attached to its sentence when you correct surrounding sentences or change paragraph spacing.
- Narration cleans up empty brackets and stranded separators when you ignore an aside or a word at either end of a sentence.
- The ignored-text list distinguishes separate occurrences of the same words when you restore them.
- Recoverable errors include a GitHub bug-report link with an error ID and basic diagnostics, including when the Windows app cannot start.
- Windows startup returns to recovery controls when a restart fails, and error references stay available in local logs after reopening the app.
- Keep alternating chapter headers out of continuous narration when they repeat across nearby PDF pages.
- Use Tab to indent and Shift+Tab to outdent in the writing and reading-text editors, then press Escape followed by Tab to move focus.
- Questions ending in a link keep their question mark when read aloud.
- Imported Unicode question marks keep their question delivery instead of disappearing or being spoken as the names of punctuation marks.
- End export subtitles and read-along EPUB highlights when the sentence finishes, before a narration pause.
- Simple TTS keeps sentences together where possible instead of cutting them at a short character limit.
- Scrub within short Library recordings that contain just one sentence.
- See where a custom writing request goes before sending it. Earlier chat is shared only when you choose to include it.
- Clear a saved model key without removing the connection, and stop an active custom request from the assistant.
- Download the World English Bible from a versioned catalog that remains available across app releases.
- Delete imported documents again when using the older authenticated network connection.
- An interrupted book download or a full disk leaves no partial download behind.
- Update notes and other detailed dialogs use more of the available window width, making long text and side-by-side controls easier to read.
- Apply security updates to the optional Voice Designer engine.
- Apply a security update to the optional Chatterbox voice-cloning engine.
- Fix a security issue when opening compressed documents in the Windows app and its browser and phone sessions.
- Require an update or repair before optional voice engines use an outdated runtime.
- Verify Voice Designer’s model files before loading them.
- Closing a dialog returns keyboard focus to the control that opened it so you can keep working from the same place.
- Long document and voice filenames, Assistant previews, and error messages wrap on small screens.
- The audio mixer stays within short windows, including when you open it from the phone-sized player.
- The desktop update notice leaves room for the rest of the app when a release has long notes.
- Reader headings and controls fit narrow windows, and hovered primary buttons are easier to read in the dark theme.
- Navigating Help and Settings by keyboard keeps focus in a useful place.
- Keep recent document downloads in Exports when several files are prepared at the same time.
- The Views panel now lines up with the top of the Library search bar on wide screens.
- If a page cannot load, its explanation, error reference, and Retry button appear together in a panel.
- See the author and language in the Library when an imported FictionBook or older Kindle book provides them.
- Narration keeps the selected voice after an interrupted voice preview.
- Release narration audio when reading finishes, the sleep timer stops playback, or you move to another sentence while paused.
- Release obsolete narration while waiting after a seek or a voice or pace change, and cancel unfinished prefetch when generation fails.
- Pressing Pause keeps narration stopped even if the audio was still starting or the sentence had just ended.
- Reader selection controls stay clear of Search and the playback bar as you scroll, even when they wrap onto several rows.
- Changing a selection quickly with the keyboard applies actions to the text you actually selected.
- Use Report on GitHub from recoverable errors to open a bug report while keeping any retry action available.
- Open Windows downloads and walkthroughs directly from the project documentation.
- Delete your TTSNative data from the Windows app and see a warning if any files could not be removed.
- Open several documents in the Windows app without losing earlier selections.
- Retrying narration after an interrupted voice change now uses the full fine-tuned voice.
- The app waits briefly for an unresponsive voice engine to exit before continuing.
- Voice requests can finish when an optional voice engine prints unexpected output.
- Windows installations include the Microsoft runtime library required to start Chatterbox and Voice Designer on a clean PC. Narration using these engines also works from the browser and paired phones when the Windows host has the engine installed.

### Security

- Before a direct Windows update starts the installer, TTSNative stops library writes and verifies a fresh Complete backup.
- TTSNative asks you to save an unsaved Writing Desk draft before closing or updating the Windows app.
- Find automatic update backups in Backup & recovery with the version that created them.
- Automatic update backup rotation keeps the three latest verified copies and preserves backups you make yourself.
- Update the optional offline dictation engine. If you set it up before, use **Download offline dictation** to install the replacement runtime. TTSNative can reuse your verified English model.
- The optional Chatterbox voice-cloning engine includes security fixes in its underlying libraries.

### Technical

- Expand the native CLI and MCP catalog with narration rules, ignored text, Simple TTS extraction, storage, accelerator maintenance, and library and manuscript backup workflows.
- Add MCP operation selection, CLI JSON input from stdin, and document and manuscript download support.
- Book Composer shares the Writing Desk draft, editor, save history and Library playback infrastructure.
- External manuscript protection publishes separate, verified archives of committed revisions and restores them without overwriting an existing manuscript.
- Deduplicate error references across retries, bound journal traffic, and guard native startup against stale operations.
- Show official Windows install links in offline website previews and build the previous-installer list from verified published release assets.
- Verify installer availability and exact release companions, and document library compatibility and rollback boundaries for each published Windows release.
- Verify and cancel custom provider requests against the exact connection revision.
- Generate the CLI and MCP capability inventory, and require an explicit automation decision for new API routes.
- Require an automation review for changed application capabilities and record the remaining Windows assistant acceptance checks.
- Roll in the Cargo, GitHub Actions, Python, and npm updates from Dependabot PRs #143–#149.
- Use filelock 4.3.0 in the server and resolve the affected minimatch 11 dependencies to 11.0.5.
- Pin the optional Windows Voice Designer runtime to patched CPython 3.11.18.
- Remove the unused Gradio demo dependencies from the Chatterbox lock.
- Preserve committed recovery points across backup coalescing and allow a bounded final backup attempt at server shutdown.
- Verify the public file size and SHA-256 of every catalog download before publishing a release.
- Use wider responsive dialog sizes for long release notes, previews, forms and lists, and preserve gutters around centered dialogs.
- Update the hash-pinned PyTorch, setuptools, and wheel artifacts in the separately downloaded Windows pack. Install the pinned packaging dependency before building offline sources.
- Document the remaining desktop and Voice Designer dependency findings from the Scorecard investigation.
- Keep TorchAudio 2.11 and the existing CPU and CUDA 12.6 channels. Audit both locked worker variants without the previous PyTorch advisory exception.
- Bundle CPython 3.12.16 through uv 0.13.8 and require complete dependency lock and advisory evidence.
- Pin the Windows desktop shell's JSON parser to serde_json 1.0.157 for two RustSec fixes.
- Audit independent dependency inventories and verify packaged runtimes against their release manifests.
- Publish distinct Voice Designer and Chatterbox CPU and CUDA dependency inventories with release evidence.
- Exercise reflow, overlay focus and feedback through shared components and populated Playwright workflows.
- Record the release acceptance conditions for revisiting long-session renderer growth.
- Remove expired npm and uv dependency cool-down exceptions while retaining the locked security fixes.
- The worker locks the same package versions. Its updated lock fingerprint can trigger the usual optional Chatterbox worker update prompt.
- Invalidate the Chatterbox voice selection before auditioning so the next render restores its requested conditioning after an error.
- Clear obsolete narration prefetch and update Media Session metadata only when its displayed contents change.
- Establish the 2.6.0 persisted-data and managed recovery compatibility baseline.
- Preserve the portable ZIP format and stable backup IDs when recording and rotating verified automatic Direct update backups.
- Position selection actions within the visible Reader scroll area and synchronize programmatic keyboard selections before toolbar activation.
- Close WebView2 and the backend before erasing the two app-owned folders inside the main process. Keep the single-instance lock during removal and guard directory identity and reparse boundaries.
- Process Windows Open With arguments in a bounded native queue. Keep the loopback import path and report unreadable files and excess selections after importing the other accepted files.
- Ensure the loopback import client can start before any updater request and in Store builds.
- Restore Chatterbox's original weights before retrying or switching from a partially applied adapter.
- Wait for the worker process to exit after force-killing it and log a warning if the bounded wait expires.
- Decode worker replies as strict UTF-8 one line at a time and log a generic warning for malformed lines or non-object JSON.
- Compare six representative appearance screenshots in pinned Chromium and document baseline review and native accessibility acceptance.
- Record backlog fixes, focused verification, and the remaining acceptance gaps.
- Verify read-along EPUB playback, highlighting, and chapter navigation in Thorium Desktop.
- Record resolved backlog issues, live interoperability results, and the remaining Windows installer checks.
- Record the public 2.5.0 Windows update, installer, and website verification.
- Consolidate documented cleanup, unfinished work, and verification gaps in the repository backlog.
- Document the integrated branch, protected Windows candidate, GitHub and Pages publication, and Microsoft Store rollout checklist.
- Update typescript-eslint to 8.73.0 and remove the scoped minimatch override. The lock retains minimatch 11.0.9 for the affected lint tooling.
- Set the December 3 proofreading post’s scheduled publication time to 3:30 PM Central.
- Reduce the public video sizes while keeping their audio and dimensions. Complete walkthrough captions and descriptive transcripts, and enforce the published asset budgets during the site build.
- Improve website focus, validation, and visual stability. Reduce screenshot transfer, exclude unreferenced media, and cover public asset budgets and playback cleanup.
- Give the genuine Kokoro recordings a homepage shortcut and a compact audition grid, and keep sample playback and the browser reader from talking over each other.
- Keep rapid sample switches from canceling the newer recording. Cover keyboard playback, handoffs between recordings and browser speech, and the absence of browser model assets from the public build.
- Expand the website’s voice audition and offer on-device and online browser voices in one picker, with a compact scrolling menu and confirmation for online playback. Add blog search, date sorting, pagination, article artwork, and a proofreading guide. The homepage reader accepts pasted text with a character count and length limits.
- Align the blog controls and identify the homepage recordings as Kokoro voices from the Windows app.
- Correct the published 2.5.0 SQLite schema used to validate Windows upgrade evidence.
- Update Windows Tauri, the server HTTP client and the web build and test dependencies. Match the Vitest and Testing Library versions so DOM assertions stay typed and verified. Patch build-only minimatch advisories and update the pinned Node setup action.
- Update Chatterbox to Transformers 5.25.1 and Diffusers 0.42.1, and use attested CPython 3.11 wheels for the Pillow 13.0.0 backport.
- In the optional Chatterbox worker, Transformers 5.25.1 addresses [GHSA-p9cj-vqc4-6qf6](https://github.com/advisories/GHSA-p9cj-vqc4-6qf6), which affects Transformers before 5.25.0. Pillow 13.0.0+ttsnative.1 backports the fix for [GHSA-rr9w-vmjp-9cg9](https://github.com/python-pillow/Pillow/security/advisories/GHSA-rr9w-vmjp-9cg9), which affects upstream Pillow through 13.0.0.

## [2.5.0] - 2026-12-01

### Added

- Read a short passage in Simple TTS. Paste text or open a file, preview a voice, and listen without adding a document to your library.
- Edit the reading text in your library, review previous changes, and undo or restore revisions while keeping the imported original.
- Attach private comments to a passage or chapter and jump to their text from the reader.
- Save a text, Markdown or Word copy of a document, or open a print preview to save a PDF.
- Create and verify portable library backups and recover them into a separate folder.
- Import WAV files in Music & sound effects up to the standard WAV size limit, assign them to books or sections, and review audio imports in Storage.
- Install optional Kokoro acceleration on compatible Windows PCs with NVIDIA graphics. TTSNative checks for known card and driver incompatibilities before downloading the runtime.
- Describe an original voice, compare previews, and save it for reading, character casting, and audiobook export. The optional local Voice Designer pack also enables the included Harbor Narrator voice.
- Change the speaker for an individual quote in Review dialogue, keeping the narration and any other speakers in the sentence.
- Download Denis to preview and read Russian documents aloud offline without installing the US English Piper voices.
- Start with an editable prompt in Voice Designer to audition English speech with a Russian accent.
- Write and format a manuscript chapter by chapter, recover earlier drafts, and download the saved work in a choice of formats.
- Open the assistant to create manuscripts, find books, and use app commands immediately. Add an optional Ollama or llama.cpp model for writing help.
- Choose optional voice and writing tools to review in Settings after Windows setup.
- Dictate into Simple TTS or a manuscript chapter with the optional offline English transcription component. Windows x64 uses a verified prebuilt runtime. The macOS and Linux host browsers can build the pinned source with compatible development tools already installed.

### Changed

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
- Review and edit Markdown before import, then reopen its saved source to make a revised Library copy.
- Correct a speaker at the highlighted sentence and change the pause after a passage from the reader.
- Use everyday phrasing and partial titles in App commands, or type a slash to search and fill in supported commands.
- Back up before a Windows update with a verified library ZIP that keeps comments, drafts, recordings and export work on a separate drive. Save device preferences, including voice favorites and reader layout, alongside the ZIP.
- Enter a custom post-sentence pause up to 10 seconds, and save a draft directly from the unsaved-changes prompt before leaving.
- Keep document edit errors visible at the top of the edit dialog.
- Label new manuscript reading copies with the saved draft revision.
- Import larger books, covers, recordings, and backups. The app warns about large files and explains if disk space or a document's contents prevent processing.

### Fixed

- A development build shows its own notes as preview notes so you can tell which release is installed.
- Changing a bundled book's reading mode keeps the voices and effects you assigned by hand.
- Help guides scroll with the page and open at the top. Scanned PDF review uses the same file picker as other imports.
- Library views, collections and folders share aligned icons, labels, counts and action columns.
- Recognize snarled dialogue and follow speakers through clear action beats, pronouns, and alternating turns when the manuscript provides enough context.
- The page title and transport share a centerline. Player resize and close controls appear on hover or keyboard focus and stay available on touch screens.
- Kokoro's CPU runtime reduces stalls on machines with fewer available cores, and Chatterbox can recover from recognized CUDA driver and kernel incompatibilities when CPU fallback is allowed.
- Voice Designer downloads can follow Hugging Face's documented CDN redirects while still verifying every file against its pinned checksum.
- Show recovery instructions and a GitHub issue draft with a matching error ID when dictation fails.
- Choose and test your dictation microphone in the editor. Device preference backups include the selected input.
- See which microphone is open, check its signal, and start or finish dictation with Alt+Shift+D in the editor.
- Windows desktop dictation loads the libraries it needs from the app so it can run on a clean PC without a separate system installation.
- Markdown line breaks now stay within their paragraphs and are respected in both reading and playback.
- Keep wrapped Markdown titles as a single heading when importing and exporting. Deliberate line breaks still work in headings and poetry.
- Let visitors start the Windows installer download with a button on the download page.
- The reading position follows narration again after using the keyboard to jump to another sentence.
- Release the current narration audio when you close the reader. Pausing still lets you resume in place.
- Show the full development build identifier in About so it is distinguishable from the server version.

### Security

- Update two libraries used by the desktop app to address published security advisories.

### Technical

- Give the homepage a reader that opens local text files and speaks with on-device system voices.
- Preserve new source bytes, edit history, comments and managed media through SQLite migrations.
- Keep local agent and paired-device capabilities aligned with ownership and privacy boundaries.
- Require installed Windows upgrade and recovery evidence, and publish only the Windows artifacts that passed certification.
- Scan the Rust desktop shell with CodeQL, run advisory OpenSSF Scorecard checks, and restrict release retries to unpublished versions.
- Organize the public site into standalone pages, add a maintainer blog and a theme toggle, and refresh the walkthrough screenshots.
- Add a Support TTSNative section with links to report problems, contribute, and support development through PayPal.
- Display the OpenSSF Best Practices Passing badge on the website and in the repository README.
- Store bounded manuscript history separately from shared chapter text and preserve it in database and portable backups.
- Separate local model adapters from the permission-aware application tools and verify local-only behavior before inference.
- Include the publication time and timezone in the website videos’ structured upload dates.
- Stream local file uploads to disk with free-space checks. Windows file associations use the same importer without buffering the file in the webview.
- Publish the verified direct release and website before submitting the unchanged Store package for separate Microsoft certification.
- Exercise Library address parsing with generated valid and invalid shelf identifiers in the web test suite.
- Update rustix from 1.1.5 to 1.1.6 ([RUSTSEC-2026-0486](https://rustsec.org/advisories/RUSTSEC-2026-0486.html)). The 2.4.0 source lockfile used 1.1.5.
- Update Tokio from 1.53.2 to 1.53.3 ([RUSTSEC-2026-0386](https://rustsec.org/advisories/RUSTSEC-2026-0386.html)). The 2.4.0 source lockfile used 1.53.2.
- Add a regression test for image-only lines in Markdown.

## [2.4.0] - 2026-11-30

### Added

- Import several documents at once and see which files were added or need attention.
- Read scanned PDF pages with optional text recognition installed on the computer running TTSNative.
- Preview and correct multiple page ranges from a PDF and save them together as one document.
- Review suggested speakers, correct uncertain lines, and teach the reader custom dialogue tags.
- Queue MP3 or M4B audiobooks for up to ten books, with a voice, pace, format, and chapter range for each.
- Search exports by title, file name, format, or status, and page through the history.
- Follow individual words when the English Kokoro voice provides matching word timings.
- Open a supported file from Windows File Explorer, or share one to the installed Android web app when it is served over trusted HTTPS.
- Download included books when you want them on Windows. Enable them in Settings, then remove downloaded originals when you need the space.
- Go back or forward from the toolbar, collapse the sidebar, or click the TTSNative logo to return to All documents.
- Choose how many times each sentence plays and whether to highlight the sentence, individual words, or neither.
- Start with a guided walkthrough. Search Help & Tutorials offline, or press Ctrl+K (Cmd+K on Mac) to find documents, passages, voices, settings, and help.
- Assign aliases to characters and carry their aliases and voices into another book with a saved cast.
- Record a short pronunciation reference to compare by ear, and back up or import the library-wide pronunciation dictionary.
- Download Kristin and Norman, two optional US English Piper voices for reading and exports.

### Changed

- Choose the Microsoft Store or the direct Windows installer on the download page, with source setup instructions for macOS and Linux.
- Find related Settings together under category headings and restore appearance, reading, playback, or the default voice separately.
- Zoom the Windows app with keyboard shortcuts or an Appearance setting.
- Read release notes, release history, and book credits in wider dialogs.
- Search and page through your saved pronunciation rules and dialogue tags.
- Mark favorite voices on this device, filter by engine, published grade and availability, and sort by name or grade.
- Browse your library, update reading settings, and manage exports from a compatible local assistant.
- Find public guides for reading offline, making audiobooks, and assigning voices to characters.

### Fixed

- Settings and the sidebar show the release number without the development build suffix.
- The Windows app keeps a single title bar after upgrades, and the Library header fits narrower windows.
- Characters keep their assigned voices with present-tense dialogue tags such as “murmurs,” “replies,” and “demands,” including tags after closing punctuation.

### Security

- The Windows app can reject malformed navigation addresses without closing unexpectedly.
- Pairing limits what phones can access, and turning off phone access also stops a connection that is still starting.

### Technical

- Reapply the pending npm, Python, Rust, and Actions updates, including both RustSec desktop fixes.
- Recognize a wider range of English dialogue, including inflected tags and several speakers in one sentence, while preserving the source text and sentence indexes.
- Render bounded PDF images with PDFium and use an optional local Tesseract executable for recognition.
- Keep document batches on the existing upload endpoint and stop unsent files at the paired-device work limit.
- Add a loopback-only API operation catalog, a CLI dispatcher and a stdio MCP server that share the app's validation.
- Update individual dialogue tags atomically across windows and paired devices.
- Record the published 2.3.0 updater, clean Windows installation, live website and official Store package verification, preserving the scope of earlier candidate evidence.

## [2.3.0] - 2026-11-17

### Added

- When the voice-cloning engine can't be installed on a PC, Voice Studio can make a matched voice instead: a stand-in mixed from TTSNative's own voices at the pitch of your recording, ready straight away. It isn't a copy of the voice, and your recording is kept for when the engine can be installed.
- Ask a local assistant to open a document, read it aloud with sentence highlighting, or save it as an audiobook using your installed voices.

### Changed

- When installing the voice-cloning engine fails, TTSNative says why: Windows blocked the download, the network couldn't reach a server (and which one), the network replaced a security certificate, or the disk filled up.
- Installing the voice-cloning engine tries again by itself when the connection drops, waits longer on a slow connection, and works on networks that inspect secure connections.
- On Windows in S mode, TTSNative says up front that the voice-cloning engine can't be installed there, instead of failing after a long download.
- Voice Studio makes it clearer that a matched voice works without an extra download and that the saved recording can be used for cloning later.

### Fixed

- Your local library and saved voices stay usable without an internet connection, including adding documents and generating new narration.
- The Microsoft Store app keeps voice-cloning setup files together so Windows can find them during installation.
- The website keeps published music details visible and describes optional sound effects and Immersive reading.

### Technical

- Microsoft's Store certification of 2.2.0 failed (10.1.2.10) because the reviewer's install of the voice-cloning engine ended with "Installing the Chatterbox runtime failed": `uv sync` exited non-zero on their PC, and the reason stayed in a log there. `engines/install_errors.py` now sorts uv's last lines into `install_blocked` (Windows error 4551, 1260, 1625, 225 or 226, or the matching wording), `install_certificate`, `install_network` (with the host from the failing address) and `install_disk_full`; anything else keeps `install_failed` / `update_failed` and quotes uv's last `error:` or `Caused by:` line with the home folder shortened to `~`.
- `chatterbox_env.sync_environment` runs uv again after 5 s and 15 s when the failure was a dropped or stalled connection, and once with `UV_SYSTEM_CERTS=1` when a certificate was replaced; it sets `UV_HTTP_TIMEOUT=120` unless the environment already has one. `modelstore` builds its HTTPS client with `httpx.create_ssl_context()` plus the computer's own store (`load_default_certs`), and a failed download names the host.
- `engines/device_policy.py` reads `SkuPolicyRequired` under `HKLM\SYSTEM\CurrentControlSet\Control\CI\Policy`: 1 is Windows in S mode. `EngineInfo.blockedReason` then carries the sentence the engine panel shows in place of the install button, and `install` refuses with `install_blocked`.
- Store build, found while tracing the failure: inside a packaged app Windows does not search `PATH` for DLLs, so putting the runtime's folder first on `PATH` (2.2.0's fix for PCs without the Visual C++ redistributable) did nothing there. The server now names the folder in `LTTS_VC_RUNTIME_DIR` and the worker loads `vcruntime140_1.dll`, `msvcp140.dll` and `msvcp140_1.dll` from it by full path before anything imports PyTorch (`compat.preload_vc_runtime`). Checked in a process with a package identity on Windows 11 26200: a load by name through `PATH` fails, and a load by name after a full-path preload succeeds.
- Store build: the worker is started as `python -I -c <bootstrap> <project>/src` (`engines/worker_launch.py`) instead of `-m ltts_chatterbox_worker`, so it no longer depends on the path uv recorded for the editable install. The Store installs each version in a new folder, which would have broken every cloned voice at the first update.
- Matched voice: `POST /api/voice-profiles/{id}/matched-voice` (`{"tone": "deeper" | "lighter" | null}`) measures the median pitch of the profile's reference (normalized autocorrelation on a 16 kHz copy, `voices/matching.py`), picks the two US English Kokoro voices that bracket it in `voices/builtin_pitch.json` and saves them as a blend named `<profile> (matched)`, replacing an earlier one of that name. A Kokoro blend's pitch follows the log-linear mix of its parts' pitches; with the real model the result lands within about a semitone of the target between the built-in voices' own pitches (86 to 204 Hz). `npm run test:inference` checks the table against the model and rewrites it with `LTTS_WRITE_BUILTIN_PITCH=1`.
- `scripts/desktop/msix.mjs` clears, in the package's own copy, a PE certificate-table entry that points past the end of its file (`scripts/lib/pe-certificates.mjs`). python-build-standalone's `zlib1.dll` ships that way, and the Store's signing step rejected the first 2.2.0 package for it (0x800700C1). The direct-download runtime is not changed.
- The voice-cloning worker's lock changed with the dependency update below, so an installed engine offers its one-click update after this release.
- Re-applies Dependabot #94, #95 and #99–#105 by hand, each proposed after the cool-downs in `.github/dependabot.yml`: Tauri 2.12.4, tauri-build 2.7.4, tauri-plugin-updater 2.14.1 and tauri-plugin-single-instance 2.5.5 in the Windows shell, with `Cargo.lock` combined from Dependabot's four locks (tauri-codegen and tauri-macros 2.7.4, tauri-runtime 2.12.2, tauri-runtime-wry 2.12.3 and ico 0.6.0, which no longer needs png 0.17); @tanstack/react-query 5.105.1, lucide-react 1.66.0, react-router 8.5.1 and vite 8.3.5 in the web app, and the development tools @tauri-apps/cli 2.12.4, eslint 10.14.0, globals 17.14.0, jscpd 5.4.2, knip 6.44.1 and typescript-eslint 8.72.1; fastapi 0.162.0, starlette 1.10.0, pydantic 2.14.2, pydantic-settings 2.16.2 and onnxruntime 1.31.1, and the development tools pytest 9.2.0, ruff 0.17.3, mypy 2.4.1 and httpx2 2.16.0, with the server's lower bounds raised to match; opentelemetry-api 1.45.2 in the server's and the voice-cloning worker's locks; and `github/codeql-action` v4.39.3 (`33d7b85da1a04171e211befe2c739303b9a4c066`). The licence inventory is regenerated; no licence changes.
- Pin only minimatch's 10.x dependency line to 11.0.9 for GHSA-g3hv-75wg-m249 (Dependabot #70) and the later GHSA-cf2h-pxjq-68xw, GHSA-hqmv-qgp3-jx75 and GHSA-c859-jr93-m5j4, leaving unaffected 3.x and 5.x users alone. The affected copies belong to ESLint and typescript-eslint development tooling, not the shipped app. Temporary package-specific cool-down exceptions cover minimatch 11.0.9 and its required nonrecursive matcher 1.1.0; install scripts remain disabled.
- Confirmed that both Python locks already use opentelemetry-api 1.45.2, which fixes GHSA-mf5v-w3w3-f6cg (Dependabot #68 and #69), from pull request #106.
- Clarify the optional cloning engine and later use of the original saved recording; add regression coverage for switching from a matched voice to the cloned profile after the engine is ready.
- README and wiki: the Windows installer is described as published (since 2.1.0, at ttsnative.com/download), not as coming. The README no longer names the newest version in its text; it points at the badge, which stays right on its own. The hand check of the interactive installer and SmartScreen is described as done before each major or minor release.
- `docs/guides/testing.md`, "What the coverage numbers mean": states the two `# pragma: no cover` comments and what the coverage settings exclude, the Chatterbox worker at about 930 lines, the Node scripts at about 9,600 lines, and the 16 `*.test.mjs` files that `npm run test:scripts` runs in CI. `docs/guides/windows-distribution.md` says which version its download check used.
- `docs/releases/2.2.0.md`: `date` corrected from 2026-10-30, when the notes were prepared, to 2026-11-06, the UTC date GitHub published the release, with `revised: 2026-11-06`. The release history pages now match the home and download pages. Copies already installed and the published `latest.json` keep the old date, and the `[2.2.0]` heading in `CHANGELOG.md` still says 2026-10-30, because only a release pull request writes that file.
- Run local API queries and mutations with TanStack Query's `networkMode: 'always'`; regressions cover an uncached offline library, document creation, real narration and sentence advancement without blocking loopback HTTP.
- Set `UV_CACHE_DIR` to the desktop app's unvirtualized `tools/uv-cache` folder, so uv and its downloaded Python share the interpreter-probe files. Keep the existing package capabilities and virtualization exclusion unchanged.
- Evaluate nested website release conditions with a stack, preserve undecided wrappers, and reject malformed marker pairs instead of dropping published content or exposing unreleased content.
- Record the initial clean-VM Store install, bundled and matched narration, MP3 playback, and the offline-query and Python-probe failures; the replacement package still needs a physical offline and engine-install retest.
- Record the unpatched development-only picomatch advisory, its build-tool exposure and its absence from the Store runtime, with upstream follow-up.
- Copy the app's bundled Visual C++ runtime into immutable, content-addressed directories in the worker's user folder before loading it; verify existing copies and publish new sets atomically.
- Record validated worker exception classes, numeric OS errors and bounded module/line frames while discarding raw stderr, exception messages and input filenames at every log level.
- Add a portable MIT-licensed Agent Skill, standalone local command helpers, authenticated instance discovery and request-scoped reader tickets; reuse existing import, playback and resumable export pipelines.
- Validate the free distribution with a deterministic text-only ZIP builder and an independent Python ZIP reader in CI; document setup, privacy, platform limits and marketplace copy.

## [2.2.0] - 2026-10-30

### Added

- **Immersive** reading experience for the six curated books: the characters' voices, the book's sound effects placed in the Sounds panel, and the recommended music track chosen for this device. Sound effects and music still stay off until you turn them on in the player.
- Six more background music tracks: three piano pieces (a Chopin nocturne and two Beethoven sonata movements) and three nature recordings (gentle ocean waves, rain in a forest and a small stream), each running about five to eight minutes before it repeats.
- Select text in a document and choose Sound effect to place a sound at those sentences.
- A **Sounds** tab in the reader can suggest a few sound effects for the chapter you are viewing where the text describes a sound, such as a creaking door or distant thunder; you hear each one, then accept, dismiss or swap it.
- You can add any sound from a bundled library at the sentence being read, choose when it plays and how loud, turn it off or remove it, and your arrangement stays with the document.
- Sound effects play beside the narration with their own volume and an intensity setting, and are off at the start of every narration until you turn them on.
- You can delete everything TTSNative keeps for you from **Settings → About → Delete my data…** in the Windows app. It asks you to confirm, then closes and removes your library, voices, recordings, settings and logs.

### Changed

- The reading experience no longer says sound effects arrive with a later version: it says how many it placed, and the Sounds panel marks them "From the reading experience". Adjust one and it becomes yours; remove one and it stays gone until you choose the experience again.
- Background music uses the same small amount of memory however long a track is, and passes from one part of a track to the next without a click, also on phones.
- The Voice Studio's Import a voice and Create voice buttons sit side by side instead of stacked.
- In a curated book's reading experience, the recommended background music track is named the way the player names it, and **Use this track** makes it this device's choice in the player at the recommended level. Music still stays off until you turn it on there.
- Eight sound effects whose synthesis is not convincing yet (the dog, owl, wolf, horse, birdsong, crowd, breaking glass and clashing swords) are marked **Experimental** in the library: they are never suggested automatically and a reading experience leaves them out, but you can still add one by hand.
- Sound effects never play louder than the narration: by default they sit well under it, and at the loudest settings an effect only reaches the narration's own level.
- Each voice card now shows a one-line credit naming the model behind the voice, its licence and that the voice is synthetic, with a Credits link to the full wording, given once at the end of the Voices page.

### Fixed

- Copy diagnostics no longer does nothing on a phone: when the browser can't copy, the details appear so you can select and copy them yourself.
- The reading experience no longer says that background music recommendations arrive with a later version: they are here.
- In the Voice Studio, a reading recorded far too quietly is now called too quiet, instead of being reported as having no speech at all.
- In a noisy room, the Voice Studio no longer says a take was cut off mid-word when the reading ended normally.
- The Windows installer checks that the drive has room for the new version before it touches anything, and says so plainly when it doesn't; an update that can't go ahead for lack of space reopens the version you have.
- When no update has been published yet, the app says so instead of blaming your internet connection.
- The uninstaller's question about deleting your data now names everything it would remove: the data folder, the remembered window position and the entry the installer keeps for its folder.
- Background music no longer clicks each time a track starts over in the Windows app, Chrome and Edge: newer versions of their audio decoder dropped a fraction of a millisecond from the start of each track.
- In windows between 768 and 1023 pixels wide, such as a tablet or a narrow window beside the sidebar, the player bar no longer pushes its voice, speed and export buttons past the edge: it uses the two-row layout there, with the audio mixer beside the play button.
- On phones the position slider is no longer squeezed between the buttons. It gets a line of its own, and on touch screens every slider responds to a 44-pixel-tall area, not just the thin track.
- Removing a voice from a blend no longer moves the other voices' choices, or your keyboard focus, onto the wrong row.
- In the library, drop documents on a folder's name to move them there; the whole row still lights up while you drag.
- On very narrow phone screens, the Voices page no longer scrolls sideways.
- A voice that can't be used yet is no longer greyed out, which made its card hard to read; it has a dashed outline and still says its engine isn't installed.
- On a Windows PC with few other programs installed, such as a new one, installing voice cloning no longer stops with "The voice engine reported an error".

### Security

- Security updates for libraries in the optional voice-cloning engine, among them a critical fix for decoding compressed downloads.
- If you installed voice cloning, the app offers a quick update to it.
- Updated libraries throughout the app, including the speech engine's runtime and the Windows app's shell.
- A security update for one of the local server's libraries.
- If you installed voice cloning, the app offers a quick update to it: its list of components now names the same library's fixed version, though that library was never installed.
- A paired phone or tablet can no longer remove a saved cast; like other deletions, that is done on the computer, and the phone says so.
- A phone or tablet may ask for voice previews and alternative takes of a sentence in moderation; after a burst it is asked to wait a few minutes, and told why.
- Settings and the guides now say plainly that on macOS and Linux the Audiobookshelf key is kept in a file only your user account can read, not encrypted as it is on Windows.

### Technical

- Presets: `NOT_YET` and the 409 `component_unavailable` path are gone (every component is `available`); `PresetService._apply_effects` resolves anchors and places rows through `SoundEffectStore.apply_preset` (origin `preset`, status `accepted`, detector `preset:<id>@<version>`, volume `round(gain × preset volume)`, `until` from the end anchor or `duration_s / 4` sentences), records `{placed, skipped}` in `components_json` (skipped by reason: occupied, experimental, invalid, limit, unresolved), and `remove_preset` takes the rows out; the report gains `effectsPlaced`; `PresetStores` groups the service's stores. Store: `Origin` gains `preset`, `PresetEffectIn`, `apply_preset`, `remove_preset`; a PATCH makes a preset row `manual`. Web: Immersive offered, an effects line, "From the reading experience" in `EffectRows`, sound-effects queries invalidated on apply and remove. `persistence-test.mjs` applies the whole experience. No migration.
- Music is chunked. `npm run music:build` cuts each prepared loop into chunks of about 20 s (`public/music/<id>/01.webm`, …) that each carry 960 frames (20 ms) of their neighbours, checks every chunk by decoding it with FFmpeg, and limits true peaks at four times the rate over the loop wrapped in its own end and start. `library.json` tracks list `chunks` (file, frames, bytes, SHA-256) and `edgeFrames` instead of one `file` and `sha256`.
- `MusicEngine` plays a track as its chunks on one frame-exact timeline (a 48 kHz `AudioContext` where the browser allows it): the chunk playing and the next one per track, plus three recently used chunks decoded. It finds each chunk's music from the decoded length (Chromium 156 trims 24 frames from the start, Firefox 157 0–1) and crossfades every join, the loop point included, over 10 ms. This replaces the whole-buffer loop for music, and the 30 ms whole-track seam crossfade that first fixed Chromium 156's trim. `dispose()` also disconnects the master gain.
- Measured in Chromium (the page's private memory, after a forced garbage collection): +24, +31 and +40 MB for 2, 10 and 20-minute tracks walked to the end, +55 MB during a crossfade between two 20-minute tracks; decoding the whole track at once, as before: +52, +243 and +493 MB.
- `tests/e2e/music.spec.ts` (with `music-probe.ts`) measures every chunk join and loop point of all 17 tracks as the player schedules them, in Chromium 156 and Firefox 157: at most 0.92 against the limit of 1 (cut without the crossfade, up to 2.83), each next chunk on the exact frame, copies aligned. It fails with the crossfade or the trim correction removed. Measured, not listened to.
- Six tracks added (the owner's approved selection; the library test caps the library at these 17): Musopen recordings on Wikimedia Commons (public domain or CC0, with the compositions in the public domain) and Freesound CC0 field recordings (their high-quality previews), licences checked on the live and archived pages on 2026-10-22 and credited in `CREDITS.md`. The bundled music grows from 13.3 MB in 11 files to 33.5 MB in 200 (the web build from about 16 MB to 36 MB).
- Engine tests split into `engine.test.ts` (chunks and joins) and `engine.lifecycle.test.ts`, with `test/musicEngine.ts`; the shared loop helpers' tests moved to `lib/audio/webAudio.test.ts`.
- `SelectionStyler` gains a "Sound effect" button that opens `SoundLibraryDialog` (now with an optional `error`) and posts a manual effect at the first selected sentence; a looping sound's `untilSegment` is the last selected sentence. `PageHeader` actions no longer shrink beside a long description.
- Server: `ltts.sfx` (vocabulary, deterministic lexicon detector, validation gate with intensity limits, store, router) with `sound_effects` and `sound_analyses` tables (one migration at the end of the list) and the catalogue `ltts/sfx/library.json`; endpoints under `/api/sound-effects/library` and `/api/documents/{id}/sound-effects` (list, add, change, remove, review, analyse). ADR-22.
- Web: `features/sfx` (Web Audio engine with a limiter, scheduler, session following the player, provider, Sounds panel, library and adjust dialogs), a `data-effect` marker on sentences, and 36 synthesised MP3 sounds under `public/sfx/` (1.3 MB) built by `scripts/media/sound-library.py`.
- Docs: `docs/research/sound-effects.md`, `docs/research/sound-effects-research.md`, wiki `Sound-Effects.md`.
- Microsoft Store build (ADR-26): the desktop shell's `store` Cargo feature leaves out the updater plugin, answers update checks with `store` and reports `updates: "store"` in `desktop_info`, so About says the Microsoft Store keeps TTSNative up to date and hides the GitHub checks. `npm run desktop:store` builds the program with that feature and packs `TTSNative-<version>.msix` with `scripts/desktop/msix.mjs`: a full-trust Windows 11 package whose user folder is excluded from file-system virtualisation, logos made from the brand icon, identity from `apps/desktop/store/identity.json` (a test identity until Partner Center's is recorded). The Desktop workflow lints and tests the shell with the feature too, and a new "Microsoft Store package (MSIX)" job builds the package with the runner's Windows SDK and keeps it as an artifact for sideloading.
- `delete_user_data` (`erase.rs`): refuses any folder not named after the app's identifier, stops the server, and a hidden `cmd.exe` removes `%LOCALAPPDATA%` and `%APPDATA%\com.ttsnative.desktop` with `rmdir /s` (links inside are removed, not followed) once the app has closed, retrying for 30 seconds; the folder paths reach it only through environment variables. `ConfirmDialog` takes `confirmDisabled`.
- Re-applies Dependabot #71–#77 by hand, every release past the 14-day cool-down: Tauri 2.12.2, tauri-build 2.7.2, tauri-plugin-opener 2.7.1, tauri-plugin-single-instance 2.5.3, tauri-plugin-updater 2.13.3 (with minisign-verify 0.3.0); @tauri-apps/cli 2.12.2, @tauri-apps/api 2.12.3, @tanstack/react-query 5.104.2, lucide-react 1.55.0, radix-ui 1.8.0, vite 8.3.4, jscpd 5.4.1, knip 6.41.0, prettier 3.9.10; fastapi 0.143.3, pydantic 2.14.1, numpy 2.5.4, onnxruntime 1.31.0 and ruff 0.17.1 (cap now <0.18).
- Security fixes for every open Dependabot alert: undici 8.12.2 (npm, web tests only; Dependabot's 8.12.3 is still inside the cool-down); filelock 4.2.1 in both Python locks, and setuptools 84.2.0, virtualenv 21.14.13 and brotli 1.2.1 in the worker, through `exclude-newer-package` security exceptions with removal dates (docs/security/supply-chain.md). The worker's expired omegaconf exception is gone. The worker lock's fingerprint changes, so existing voice-cloning installs are offered a one-time environment update.
- `AboutSection` always attempts `navigator.clipboard.writeText` (a missing clipboard on plain HTTP now rejects instead of short-circuiting) and on failure shows the report in a read-only, select-on-focus textarea.
- Presets: `music` leaves `NOT_YET`; the report's `music` (`trackId`, `volume`, `note`) replaces `musicTrackId`; applying `music` records the track and level in `document_presets.components_json` and writes nothing else (the track a device plays is the web app's own setting there); `tests/test_library_presets.py` keeps `KNOWN_TRACKS` equal to `features/music/library.json`; `ReadingExperience` names tracks from that library and chooses them through `useMusic()`.
- `take_checks`: when the fixed −45 dBFS speech threshold finds a take short or too quiet, the whole recording is measured against its own background (its quietest tenth of 30 ms frames). At least 3 s of voice 15 dB above that background, at under −40 dBFS, now gives `too_quiet` alone: previously `no_speech` or `no_sound`, or `too_quiet` plus `pauses`/`incomplete` that followed from it.
- `cut_off` also needs the edge frames 6 dB above that background, so steady noise within 15 dB of the speech no longer reads as a word cut off.
- A local benchmark of 540 clips edited from 48 studio takes: false warnings on complete clips fell from 27.9 % to 0 %, and incomplete-take detection is unchanged (65 %).
- `hooks.nsh`: `NSIS_HOOK_PREINSTALL` compares `${DriveSpace}` on the install drive with Tauri's `${ESTIMATEDSIZE}` plus a 200 MB margin, aborts with error level 3 (a message box unless silent) and in `/UPDATE` mode relaunches the installed `TTSNative.exe`; `scripts/desktop/space-test.mjs` proves it on a 256 MB virtual disk (diskpart; administrator). `updates.rs` maps `tauri_plugin_updater::Error::ReleaseNotFound` to a new `CheckResult::NoRelease` (the web app's `noRelease` status, "No update has been published yet."), logged but not remembered as a check. `update-test.mjs` also signs B with a second throwaway key and proves that signature is refused. `scripts/desktop/processes.mjs` lists every process under the install or data folder (server, WebView2, uv, the Chatterbox worker `python.exe`); the persistence test requires none after a close or a crash. `build.mjs` takes the `TTSNATIVE_TAURI_CONFIG` overlay only for a test build (`TTSNATIVE_TEST_HOOKS=1`) and only for `plugins.updater`; a release build refuses it (`build-config.mjs`, with tests).
- Chromium 156 decodes the bundled Opus/WebM tracks 24 samples short at the start (FFmpeg 9, Chrome 152 and Firefox 157 decode the full length), so the sample-exact whole-track loop jumped at its seam on 7 of the 11 tracks (seam ratio 1.05–3.85 against a limit of 1). The chunked player (see the long-tracks change) finds each chunk's music from its decoded length and crossfades every join and loop point over 10 ms; every join of all 17 tracks measures at most 0.92 in Chromium 156 and 0.91 in Firefox 157, and the e2e test fails when the crossfade or the trim correction is removed. Sound-effect loops (MP3) decode to full length in both browsers and are unchanged.
- `opentelemetry-api` 1.45.0 → 1.45.1 (via fastapi) in `apps/server/uv.lock` for CVE-2026-114603; released 2026-10-06, so within the 14-day cool-down, no exception needed. Only that package changed in the lock.
- The same bump in `apps/chatterbox-worker/uv.lock` (replacing Dependabot #66, whose lock was regenerated by another uv version). Not reachable there: gradio, fastapi and opentelemetry-api are `sys_platform == 'never'` in both exported extras, so nothing installs them; it keeps the lock free of the flagged version. The worker lock's fingerprint changes, so existing voice-cloning installs are offered a one-time environment update.
- Player bar: the compact layout runs up to `lg` (1024 px) instead of `md`; from `lg` the title shrinks (`max-w-64`) instead of keeping a fixed width. The position row wraps, with the slider group at least `basis-60`. `Slider` is `h-11` under `pointer-coarse`.
- `npm run perf:listening` names the minutes its closing rate covers ("last N minutes"), so a short run no longer claims ten.
- SonarQube review for 2.2.0: the server, web app, build scripts and website were brought back to no open findings (long functions split into named helpers, nested conditionals unpicked, repeated literals named once, statuses in `<output>`, sorts that feed generated files given an explicit code-unit comparator so their order can't move). Security hotspots were reviewed one by one, and each verdict is recorded in SonarQube with its reasoning.
- The update test gives every throwaway signing key its own random password instead of a fixed one in the source.
- A text selection longer than 1,000 characters is never searched for a word to fix, so the edge-trimming pattern only sees short strings.
- `lan/policy.py`: `DELETE /api/cast-presets/{id}` joins `_ON_THE_COMPUTER`; voice previews and segment takes (`_BRIEF`) draw on a second per-device `WorkBudget(BRIEF_PER_WINDOW)` (`LanService.previews`, 60 per 10 minutes) and are refused with 429 `lan_busy` and a previews-specific message; `WorkBudget` takes a `limit`. The reader hides a saved cast's remove control on a phone and says where casts are removed. The Audiobookshelf Settings copy, the wiki and the threat model describe the key file on macOS and Linux. Security review for 2.2.0 in `docs/security/review-2.2.0.md`; threat-model rows for web-page import, Audiobookshelf upload and the bundled book catalog; supply-chain.md states the real Dependabot cool-downs; the licence inventory lists the bundled books and sound effects.
- Store: adding or changing an effect refuses a looping sound with no end sentence (`effect_span`), so an ambience can never be left to loop until the narration pauses.
- Catalogue: `experimental` and `qualityNote` per sound in `ltts/sfx/library.json` (the switch is `EXPERIMENTAL` in `scripts/media/sfx_recipes.py`, one line per sound; the generator writes both fields); `catalogue.suggestable(event)` and a `default_sound` that prefers a credible sound; analysis drops proposals for events without a credible sound. The listening page shows the flag and the note.
- Engine: the per-effect gain cap (`MAX_GAIN`) is 1 instead of 1.5, so no effect plays above its mastered level, which is the narration's own.
- Tests: `tests/test_sound_mix.py` measures every bundled sound (mastered at or below −19 dBFS loud, −4.5 dBFS peak) and asserts the default and worst-case margins against the measured Kokoro narration level (−20.5 dBFS), re-measured by an inference test; the web tests play music and effects together under the narration, check the default levels and that no gain is above 1, and that a pause stops both and leaving the page closes both contexts.
- `VoiceInfo.credit` (one line for the card) beside `VoiceInfo.attribution` (the full wording), both from `ltts.engines.credits` (`KOKORO`, `CHATTERBOX`, `CLONED`, `BLEND`). The full Kokoro wording credits everything `apps/desktop/licenses/kokoro/README.txt` credits (StyleTTS 2 by yl4579, Koniwa by tnc under CC BY 3.0, SIWIS under CC BY 4.0, no affiliation), and a test keeps the two in step.
- `VoiceCredits` shows each distinct attribution once with the voices it covers and where the licence texts are; a card's Credits link scrolls to it and moves focus there without changing the address.
- The voice grid is `grid-cols-1` below `sm`, so a Mandarin voice's truncated language line no longer widens the implicit column past a 320 px screen.
- An unavailable voice card is `border-dashed` instead of `opacity-70`: the dimming took its avatar initials and badges to 3.1–4.3:1, which axe flagged as `color-contrast` on `/voices` in both themes (`tests/e2e/states.spec.ts`).
- `github/codeql-action` pinned to v4.39.0 (`6f2ac81f5cd81fe351a197ba0b00d91d03cd2aee`, released 2026-10-15) in `.github/workflows/codeql.yml`, replacing Dependabot's #51. GitHub Actions follow the 7-day cool-down in `.github/dependabot.yml` (the 14-day rule covers Python, npm and the Tauri crates), which this release passed on 2026-10-22; its release notes list no security fix.
- The Windows runtime ships the Microsoft Visual C++ runtime (`msvcp140.dll`, `msvcp140_1.dll`, `vcruntime140.dll`, `vcruntime140_1.dll`; Microsoft-signed, 14.40 or later) next to `python.exe`, copied from Visual Studio's redistributable folder (or `TTSNATIVE_VC_REDIST_DIR`) and recorded with its SHA-256 in `runtime-manifest.json`. ONNX Runtime and espeak-ng need it and a clean Windows 11 PC doesn't have it, so the default voice failed to load there; GitHub's runners have it installed, so no automated check had noticed. 2.1.0 is released from the commit with this fix, so nothing changes for anyone who installed it.
- `npm run desktop:build` fails if any program or library in the runtime loads a DLL that neither ships with it nor comes with Windows (`scripts/desktop/cpp-runtime.mjs`, import tables read by `scripts/lib/pe-imports.mjs`).
- Change files declare each surface's impact (`desktop`, `browser`, `phone`, `website`, `docs`: `changed`, `unchanged`, `limited: <why>` or, for the website, `pending-release`). `lib/changes.mjs` rejects undeclared surfaces, app surfaces that diverge without a stated limitation, `none` changes that alter the app, user-facing bumps that reach no surface and undocumented New features; `check-changes.mjs --base` checks `website`/`docs` against the files the pull request changes. `npm run change` writes placeholders CI refuses. New `AGENTS.md`; CONTRIBUTING, the PR template and `.changes/README.md` describe the rule.
- The Desktop workflow's smoke test proves the installed app serves the installer's own web build byte for byte (every file under `apps/web/dist`), opens every page in `scripts/lib/app-routes.mjs` and reports the build's version; `app-routes.test.mjs` keeps that list in step with the router.
- Development wiki page: contributors add a change file (`npm run change -- <bump>`, with the five surface keys) instead of editing `CHANGELOG.md`; coverage gates are 100 % lines and branches for the web app and the server; the worker uses PyTorch 2.11; the version lives in 11 places; current code layout (`apps/desktop`, `site/`, `.changes/`, the server's `library`, `sfx`, `lan`, `speech_api` and `pronunciation` packages); links to the working rules and the release readiness gate.
- Exporting Audio: exports carry the document's own title, album and track tags (and the M4B details), never a comment or tag naming the app; where the Windows app keeps exports; the Windows app ignores `LTTS_FFMPEG`.
- Privacy and Security: the Windows app's data folder and bundled runtime, web page import and Audiobookshelf connections, the one remaining (ignored, unreachable) `torch` advisory in place of the fixed `setuptools` and reduced `torch` ones, and the unsigned installer.
- FAQ: every connection to the internet and when it happens (setup, model and engine downloads, web page import, Audiobookshelf, the Windows app's update check and update download); platform claims limited to what CI tests; phones don't import voice recordings.
- Local speech API guide: the Windows app's ports (8770 to 8789) and where to find the port in use.
- Getting Started: five pages (Library, Voices, Voice Studio, Exports, Settings), the Explore tab, current formats and web page import, and the player's bookmark, sleep timer and mixer controls.
- README: what the published 2.0.0 has against `main`, the installer not published yet (SmartScreen warning, update signature), platform testing as CI does it, the Windows app's size and data folder.
- Windows App and Installation: requirements, what the installer bundles against optional downloads (voice cloning sizes, ffmpeg), where data lives, backing up and moving it, how updates are verified, and uninstalling with data kept unless deletion is confirmed twice (naming the data folder, the window position and the installer's registry entry).
- Troubleshooting (wiki and guide): a Windows app section (log folder, SmartScreen, start-up failures, ports 8770 to 8789, the installer's free-space check, "No update is available right now", failed updates).
- New wiki page What Works Where: features against the Windows app, the browser on the computer, phones on the home network and the website, with the reason for each limit (including the per-device allowances and saved casts staying on the computer), taken from `lan/policy.py` and the interface; linked from Home and the sidebar.
- Settings and Models, Other Devices, configuration guide: the Windows app's update check, ports, `LTTS_*` handling and phone permissions; `LTTS_EXTRA_ALLOWED_HOSTS` and `LTTS_FFMPEG` listed.
- Bug report form: where it happened, install type, app version (Settings → About) and logs location.
- Architecture overview: the desktop shell, LAN mode, music and sound effects, the included books, exports and the speech API, with links to the ADRs.
- `npm run lint:repo` now fails when a file brings in a language, runtime or package manager the project has no security tooling for (PHP, Ruby, Go, the JVM, .NET, a second JavaScript or Python package manager, a container image and others). Adding one needs an architecture decision and, in the same pull request, its Dependabot entry, an audit in `npm run security` and scanner coverage (CONTRIBUTING.md, "Adding a language or package manager"). TTSNative uses no PHP today; this keeps it that way until its tooling arrives with it.
- `npm run perf:listening` (`tests/perf/long-listening.mjs`) measures a long listening session in Chromium: private memory per browser process every minute after a forced garbage collection, the JavaScript heap against the rest, and the page's DOM nodes and event listeners, then after a pause and under simulated memory pressure. It can run with background music, or play the same sentence audio on a bare page without the app.
- `docs/guides/performance.md` documents narration memory in long sessions (issue #44): it grows in the browser's media handling outside JavaScript, the same way without the app, about 5 MB a minute for the first 600 sentences and about 0.5 MB a minute after that. The app's own share is about 15 MB an hour, with the JavaScript heap and the DOM flat.
- The Desktop workflow builds the update test's versions A and B at the same time: one job makes the throwaway update key (`update-test.mjs --make-key`, passed to the builds as a one-day artifact of the run), two jobs build A and B in parallel (`--build old|new`), and the update test runs on their installers and signatures (`--test`). The key, its password, what the builds trust and what the test checks (wrong signature and broken download refused, verified update installed, document kept) are unchanged; `npm run desktop:update-test` with no arguments still does everything in one go.
- The release-readiness gate separates the acceptance list into **Before release** (each tick needs a "verified:" note; a **(required)** check can't be waived), **After publishing** (listed, and refused if marked before the release exists) and **Blockers** (ticked with "verified:"). The next version's gate requires the previous gated version's after-publishing checks, so post-release smoke tests can't be skipped. This removes the circular requirement that the website and download be verified before the release that creates them.
- The gate checks on GitHub that the previous release is published, not a draft, from a commit whose version files name it and that has no pending change file, so a tag on `main` by mistake is caught.
- SonarQube evidence must meet the project's policy (100 % line and branch coverage, no duplication, no bug, vulnerability or code smell, no unreviewed hotspot) whatever the server's gate allows; `npm run sonar:gate` sets the server's gate to the same thresholds on new code and the whole project. The SonarQube API calls are shared in `scripts/lib/sonar.mjs`.
- Release-readiness gate (`npm run release:gate -- X.Y.Z`, `scripts/lib/gate.mjs`): from 2.2.0 the Release workflow refuses a tag unless CI, Desktop, CodeQL and Inference & E2E passed on that exact commit, `docs/readiness/X.Y.Z/quality.json` records a passing SonarQube gate for it (or for a commit that differs only by that evidence), and `docs/readiness/X.Y.Z/acceptance.md` has every manual check done or waived with a reason and no open blocker. `npm run sonar:evidence` writes the SonarQube file from the server's API (token from `SONAR_TOKEN` only). Release builds download and verify the bundled Python and models afresh instead of restoring them from a cache.
- Website: every claim and screenshot that only holds for 2.1.0 (chapter fixes, the included books and library organisation, study aids, export subtitles, Studio noise cleanup, the ONNX telemetry note, the Library, Included books and Voice Studio screenshots) now sits in an `if:released-2.1.0` block, so the published site describes 2.0.0 until 2.1.0 is out; the download page carries `noindex` while no installer is published; the seven voice samples and both videos have accessible names, the French and Spanish quotes are language-tagged; the demo is described as 2½ minutes and the source install as the current development version. The download and release pages carry the same social metadata as the home page; the download page lists what the app needs (Windows 11 with WebView2, about 1.5 GB of disk, no graphics card); the Copy button keeps an accessible name through its states (`demo.js`); the sitemap lists `/download/` only while an installer exists; `build-site.mjs --expect-installer X.Y.Z` fails a build that would not advertise that installer, and `release.yml` passes the released version to the Pages dispatch (`pages.yml` input `expect_installer`). The head every page shares (social image, theme colours, icons, stylesheets) lives once in `site/partials/head.html`; `fillHead` inserts it where a page says `<!-- head:shared -->`, with icon and stylesheet links relative to the page's folder, and the link check resolves relative links from that folder. The website spec takes the newest finished notes file as the latest version instead of a version written into the test, and its type-check reads the module it imports for that.
- Server tests no longer time out waiting for a background job that is slow but still moving. The job manager counts every write to a job and wakes anyone waiting on it; the tests' `wait_job` sleeps on that signal instead of polling the API and fails only when a job stops changing for 10 seconds, with the job's state and every thread's stack. It removes the "job did not finish" failures of two export tests on a busy Windows runner, where each sentence's database commits waited for slow disk flushes.
- The sound-detection speed check measures its thread's CPU time instead of the wall clock, so other test workers sharing the CPUs no longer count against its budget.
- Vitest starts one worker per free CPU (at most one per core on big machines), sampled when it loads its configuration, so CPU-bound web tests keep their headroom on a busy machine; an idle CI runner keeps its usual count. The offline-server flow moves a fake clock past the retry backoff instead of waiting 3 s for it.
- ttsnative.com's installation steps describe both warnings an unsigned installer meets: Edge's "isn't commonly downloaded" (… → Keep, then Keep anyway) and SmartScreen's "Windows protected your PC" (More info → Run anyway).
- The download section leads with "Get TTSNative from the Microsoft Store" once `listed` is true in `apps/desktop/store/identity.json`, keeping the installer as the alternative (`scripts/site/store.mjs`, `<!-- if:store -->` / `<!-- if:no-store -->`, applied after the download section is decided).
- The code signing policy says the direct download is unsigned: SignPath Foundation declined on 2026-10-24 pending wider adoption (ADR-26 updated); the Microsoft Store version is signed by Microsoft.
- The Release workflow builds `TTSNative-X.Y.Z.msix` from the tag with the Partner Center identity and keeps it as the `ttsnative-store-package` artifact for 30 days; it publishes nothing. `docs/guides/windows-distribution.md` now walks through the Store submission: package, properties, listing text, screenshots, restricted-capability justifications and certification notes.
- ADR-26 and `docs/guides/windows-distribution.md`: Windows ships through the Microsoft Store as the main channel (MSIX, re-signed by Microsoft, so no SmartScreen warning) with the direct download kept and signed for free by SignPath Foundation. The guide lists the owner's account steps, the design of both packages and what is still open.
- ttsnative.com/code-signing/ is the code signing policy SignPath Foundation requires: what is signed and by whom, who approves a signature, what the app sends over the network and how to check a signature. It says plainly that 2.1.0 and earlier are unsigned. The home page footer and the download page link to it as "Code signing policy", and it is in the sitemap and the website's end-to-end tests (desktop and phone, axe).
- The release-readiness gate reads a wrapped acceptance check whole: its indented lines belong to it, so a "verified:" note on a later line counts (`scripts/lib/gate.mjs`, tested). Before, only an item's first line was read, so the wrapped checks in `docs/readiness/X.Y.Z/acceptance.md` could never pass.
- SonarQube findings in code merged since the 2.2.0 quality review, fixed without changing behaviour: `scripts/desktop/cpp-runtime.mjs` and `scripts/lib/pe-imports.mjs` use `toSorted` instead of sorting in place inside an expression; the Visual C++ runtime pattern in `pe-imports.mjs` reads `\d\w*` (the same names) so it can't backtrack; `DeleteMyData` names its caught error `error_` like the rest of the web app.
- The voice-cloning worker starts with the desktop runtime's folder first on `PATH`, so PyTorch finds the Microsoft Visual C++ runtime (`msvcp140.dll`) that the runtime ships next to `python.exe`. The worker runs on uv's own Python, which carries `vcruntime140.dll` but not `msvcp140.dll`, so on a PC without Microsoft's redistributable `import torch` failed with `OSError: [WinError 126]` loading `c10.dll` and the install's verification load reported `OSError`. Found on a clean Windows 11 VM while testing the 2.2.0 upgrade; the maintainer's PC and GitHub's runners have the redistributable, so nothing automated had noticed.
- `test_a_request_that_times_out_in_the_queue_leaves_no_work_behind` restores the usual speech-API timeout before its last request: left at the 0.3 s it sets to force a timeout, that request failed with 504 on a slow Windows runner.
- Re-applies Dependabot #83–#90 by hand, each proposed after the cool-downs in `.github/dependabot.yml`: Tauri 2.12.3, tauri-build 2.7.3 (which adds the `static_vcruntime` build dependency), tauri-plugin-opener 2.7.2, tauri-plugin-updater 2.14.0 and serde_json 1.0.154 in the Windows shell, with `Cargo.lock` combined from Dependabot's five locks (tauri-utils 2.10.2, tauri-codegen and tauri-macros 2.7.2); @tanstack/react-query 5.104.4, @tauri-apps/api 2.12.4, lucide-react 1.59.0, radix-ui 1.8.1, react and react-dom 19.3.1, and the development tools @axe-core/playwright 4.14.0, @playwright/test 1.64.1, @tauri-apps/cli 2.12.3, eslint 10.13.0, knip 6.42.0, typescript-eslint 8.71.2, @testing-library/user-event 14.6.8, vitest and @vitest/coverage-v8 5.0.5 and jsdom 30.1.3; fastapi 0.146.0, starlette 1.9.0, pydantic-settings 2.16.0 and httpx2 2.14.0, with the server's lower bounds raised to match; and `github/codeql-action` v4.39.1 (`9b3254085494b55a0f7c4c2b3d2d52cc712ce370`). The licence inventory is regenerated; no licence changes.
- The release-readiness gate no longer requires a SonarQube result: the maintainer runs SonarQube when they choose. `qualityVerdict` is optional, so a missing, failed or out-of-date `docs/readiness/X.Y.Z/quality.json` is shown with `!` and never fails `npm run release:gate` or the Release workflow; `unmet()` counts only the required verdicts. A recorded result is still judged against the project's policy. The release process guide and the wiki say so.
- `test_a_request_that_takes_too_long_answers_504` restores the usual speech-API timeout before its last request: left at the 0.3 s it sets to force a timeout, that request failed with 504 on a slow Windows runner (CI on `main` at `3d0aedc`), as its sibling in `test_speech_api_load.py` did before.
- The library rail test's recently added document is created on the day the test runs. Its fixture date of 19 October fell outside the 14 days that Recently added counts on 2 November, and the test has failed on every run since.

## [2.1.0] - 2026-10-22

### Added

- **Model integrity checks and repair.** Every model file is checked against its published SHA-256
  checksum before an engine loads it, including files installed long ago. A missing, incomplete or
  mismatched file puts the engine in a **Needs repair** state that names the file, and **Repair**
  downloads only the damaged files again. `npm run setup`, `npm run doctor` and `ltts models verify`
  report and fix damaged files too, and speech that comes back empty or invalid is refused with a
  clear message instead of a server error.
- **Project website** rebuilt for TTSNative: features, the overview and demo videos, screenshots,
  privacy, install steps, how it is built and a FAQ, plus a speech demo that uses the browser's own
  voices (clearly labelled as not TTSNative's, with online voices flagged). Built and link-checked by
  `npm run site:build`, tested in Chromium and on phones, and published to GitHub Pages.
- **Studio voices:** a guided, resumable session for your most faithful voice. A microphone check
  (including a thin, "tinny" microphone), 48 passages in six styles recorded losslessly or imported
  from a long recording, then a build that averages the speaker over the session, tests five candidate
  voices and lets you pick by ear. Quick voices are unchanged.
- **Delivery** for custom voices: Steady, Natural or Expressive.
- **Microphone tone checks** (bright or thin, measured on vowels so "s" sounds don't count) in every
  voice-recording check. In a studio session, the microphone check plays your recording back, picks
  your USB/XLR microphone, and can correct the tone automatically, with a before-and-after preview.
- **Chatterbox updates in place:** when the worker's locked packages change, Settings → Engines &
  models offers "Update available" instead of a reinstall.
- **Recording cleanup** for quick and studio voices: background noise reduction, a low-rumble filter
  and treble and low-end controls, with a suggestion measured from the recording, a before-and-after
  preview, and your last choice remembered for the next recording. Noise reduction follows the
  approach of [noisereduce](https://github.com/timsainb/noisereduce) (MIT), re-implemented without
  new dependencies.
- **Adjust this section** in the reader: rename a chapter or move where it starts, sentence by
  sentence.
- **Pronunciation dictionary** (Settings → Pronunciation): whole-word rules such as "Kael" → "Kale",
  optionally case-sensitive, heard before saving, applied to reading, previews and exports; only
  sentences containing a changed word are regenerated.
- **Bookmarks and notes**: bookmark the sentence being read (button or `B`), a Bookmarks tab beside
  Contents, notes on each bookmark, and an export of all notes as Markdown.
- **Search** inside a document, with matches marked and a jump to the sentence; **library search and
  sort** (title, date added, least listened).
- **Sleep timer**: stop after 5–60 minutes or at the end of the section, always between sentences.
- **Reading text settings**: text size, line spacing and typeface, per device.
- **Export subtitles and tags**: optional sentence-timed SRT subtitles, and title, album and track
  tags in exported audio.
- **Attribution**: [ATTRIBUTION.md](ATTRIBUTION.md) (what the MIT License requires and what is only
  asked) and [CITATION.cff](CITATION.cff); SPDX licence and copyright lines in every source file, checked
  by `npm run lint:repo`; the author and licence in Settings → About, the API description and package
  metadata. The built web app now ships the licences of the packages and fonts it bundles
  (`THIRD-PARTY-LICENSES.md`). Exported audio carries only the document's own title, album and track
  tags.
- Play quiet background music under the narration: turn it on from the music button in the player, choose from eleven free tracks (ambient, fantasy, cinematic, lo-fi, focus and nature), and preview any of them before you pick.
- Music has its own volume, separate from the narration, and follows it: it pauses when you pause, carries on when you play, and fades gently in and out.
- Set the narration and the music volumes side by side in the new audio mixer in the player.
- Music is off at the start of every new narration. TTSNative remembers your track and volume on each device, but you always choose when the music plays.
- Organise your library: put documents in folders (nested as deep as you like), gather them in collections (a document can be in several), mark favourites, give each one a type and genres, and add your own tags.
- The library has a rail of views: all documents, continue reading, favourites, recently added, your collections and your folders, with a matching menu on phones.
- Search finds authors, file names and tags as well as titles; filter by genre, type and progress; sort by author too.
- Select several documents at once to move, tag, favourite, add to a collection or delete them together, or drag a document onto a folder.
- Poems and other verse keep their lines: a line break is read with a short pause and shown as a line break, not as a new paragraph.
- Explore: 25 public-domain books come with TTSNative (Alice, Frankenstein, Pride and Prejudice, Sherlock Holmes, Poe, Dickinson, Whitman, Douglass, Thoreau and more), grouped by kind, each with a cover, a description and content notes.
- Every included book says where it is public domain: always the United States, and elsewhere by its author's death year, naming the countries where a longer term still runs.
- Open an included book and it joins your library like any other document; hide the ones you don't want to see. The credits name every edition, cover artist and source.
- Reading experiences: six of the included books come with a curated cast. In the reader, choose **Multi-voice** to give Alice, Scrooge, Holmes, Elizabeth Bennet and the rest their own voices and to hand untagged lines such as the Raven's "Nevermore" to their speaker.
- **Standard** takes an experience out again and keeps every voice you chose yourself. Sound effects and music are described but arrive with a later version; nothing starts playing on its own.
- Record a guided studio session for your most faithful custom voice: a microphone check, short passages to read or a long recording to import, then pick the best of five candidate voices by ear.
- Choose how a custom voice delivers its lines: steady, natural or expressive.
- Clean up a voice recording with background noise reduction, a rumble filter and tone controls, with a before-and-after preview.
- Teach TTSNative how to say names and words with a pronunciation dictionary.
- Bookmark the sentence being read, add notes to bookmarks, and export all your notes.
- Search inside a document and jump to a match; search and sort your library.
- Set a sleep timer that stops between sentences, after a set time or at the end of the section.
- Adjust the reading text's size, line spacing and typeface.
- Rename a chapter or move where it starts.
- Export subtitles timed to each sentence, with the title, album and track filled in on exported audio.
- Read HTML pages, FB2 and MOBI books, and import a public web page by its address.
- Running headers, page numbers, footnotes and citation markers are skipped when reading aloud and exporting; they stay visible, marked as skipped, and you can read them all again or skip any sentence by hand.
- Fix how a word is said from the reader: select it, write it the way it sounds (gnocchi → NYOH-kee), hear both versions, and keep the fix for this document or for all documents.
- Export M4B audiobooks with chapters, a description and a cover, and read-along EPUB books whose text is highlighted as the audio plays.
- Pause and resume audiobook exports, even after a crash or restart; the new Exports page lists them, shows each one's place in line, and lets you resume, cancel, download or delete them.
- Send a finished export to your own Audiobookshelf server.
- Give characters their own voices, read quoted speech in a dialogue voice, and read chosen sentences as an announcement, a phone call, a radio broadcast, from far away, as a robot, quietly or as a memory.
- Mix two to four built-in voices into a new voice.
- Paste text with speech marks for pauses, voices, effects, styles, sounds and pronunciations.
- Share a custom voice as a file and import one shared with you; the file is checked completely and previewed before anything is imported, and an import never replaces one of your voices.
- Pair a phone or tablet on your home Wi-Fi to read and listen from it, with the computer doing the work (optional, off by default and after every restart; home networks only).
- Let other programs on this computer use TTSNative's voices, including OpenAI-style voice names (optional, off until you turn it on; Settings shows the exact address to use).
- Fine-tune a studio voice on its takes with an NVIDIA graphics card, and keep it only after hearing it against the voice as it is (experimental; in a blind test it didn't sound clearly better).
- Rebuilding a studio voice's speaking styles keeps the ones from before, and you can switch back.
- A high-contrast option, wider letter and word spacing for the reading text, and support for Windows high-contrast themes.
- The app's screens open even while the server can't be reached and say so, and a Reconnecting bar shows until it answers again.
- Install TTSNative on Windows 11 like any other app: it opens in its own window from the Start menu or an optional desktop shortcut, with nothing else to set up.
- The default voice comes with the app, so you can start listening right after installing.
- TTSNative lets you know when a new version is available, shows what's new, and installs it for you once you agree. You can turn these checks off.
- See what changed in every version under Settings, About, even without an internet connection.

### Changed

- **Renamed to TTSNative** (formerly Local TTS), with a new identity: an N drawn as five waveform bars,
  the app icon and favicon, logos and a brand guide (`brand/`). The repository is now
  `carsonmcrae/ttsnative`; old GitHub links redirect. Internal identifiers are unchanged, so existing
  installations keep working: the `ltts` package and command, `LTTS_*` settings, the `data/` folder and
  saved browser preferences. Releases are now named `TTSNative <version>`, with `ttsnative-*` files.
- PDF chapters now start at their heading line, not at the top of the page the outline points to, so
  the end of one chapter no longer appears at the start of the next.
- API: `POST /api/voice-profiles/analyze` returns `{report, suggested}`;
  `POST /api/voice-sessions/tone-preview` is replaced by `POST /api/voice-profiles/cleanup-preview`;
  a studio session's `tone` is now `cleanup`. New: `PATCH /api/documents/{id}/sections/{index}`,
  `GET /api/documents/{id}/search`, `/api/documents/{id}/bookmarks` and `/api/pronunciations`;
  exports accept `captions`. Database migration 5 adds the
  `pronunciations` and `bookmarks` tables.
- **Node.js 22.22 or newer** is now required (React Router 8 and jsdom 30 need it).
- Dependencies: React Router 8, radix-ui 1.7, Vitest 5, jsdom 30.
- Development tooling: ESLint 10 (ESLint 9 is no longer supported). eslint-plugin-jsx-a11y has not
  yet published ESLint 10 support, so an npm override accepts it; its rules run unchanged. The server
  tests use httpx2, which Starlette's test client now prefers; the app itself still uses httpx.
- Local TTS is now called TTSNative, with a new look. Your documents, voices and settings carry over.
- Voice recordings tell you when a microphone sounds too bright or thin, and a studio session can correct its tone automatically.
- PDF chapters now begin at their heading, so the end of one chapter no longer appears at the start of the next.
- A shorter studio session: about 15 passages instead of 48, tiers that follow what the voice uses (Foundation, Developing, Complete), a suggested next passage, and progress that weighs how clean and long your takes are.
- Studio takes name the background noise when it matters, point out a take cut off mid-word, keep the previous take to compare and restore, and say what to do about microphone problems.
- Listening times count only what is read aloud, and follow skipped sentences and the cleanup.
- The Steady delivery of custom voices is steadier, and their audio is generated again once.
- Background noise in a studio take is advice, not an error.
- Selecting text in the reader no longer starts playback from the sentence you clicked.
- English voices read money, clock times and phone numbers the way a narrator does where the meaning is clear: £1,284.50 is "1,284 pounds 50", "at 4:45 p.m." is "at 4 45 PM", and a phone number is read digit by digit. Code, formulas, ratios and lists of numbers are read as before.
- English voices read years and abbreviations naturally too: "in 1998" is "in nineteen ninety-eight", Chapter IV is "Chapter 4", and Lt. Col., Rev., Mt., Rd., Ave., Ms. and approx. become words. The text you see never changes, and a pronunciation you saved still wins.
- Every voice card says where its voice comes from and under what licence, and that it is synthetic speech rather than a recording of a person.
- Updating keeps your documents, voices and settings, and uninstalling asks twice before deleting them.
- Release history shows one version at a time: pick a version from the list or step to the older or newer one, see when it came out and what changed, and find the version you're running marked.
- The version you're running is shown at the bottom of the sidebar and leads to About, where What's new and Release history are.
- On the website, every version has its own release notes page with links to the older and newer versions, and the home page names the latest version.

### Fixed

- **Website on phones:** the install commands scroll sideways on narrow screens and can now be reached
  and scrolled with a keyboard (a labelled, focusable region). The phone tests now run axe.
- Pausing or cancelling an export never ends it as failed, and cancelling removes everything it made; after a crash, half-built files are tidied and finished sentences are kept for Resume.
- Custom voices keep a faint, steady room tone through pauses instead of dropping to dead silence, never louder than the background just before the pause.
- Numbers in brackets, such as array[3] or [0, 1], are read as written; superscripts in equations are no longer taken for footnote markers.
- Reading progress reaches 100 % at the last sentence that is read.
- Library cards no longer push the page sideways on phones.
- Importing a long studio recording, or a shared voice file larger than 25 MB, works again; before, the upload stopped with a general error.
- A file or request over the size limit is answered with a clear "too large" message instead of a general error.
- An audiobook whose title is a name Windows reserves for devices (such as NUL or CON) is exported under a usable file name.
- A paired phone's name is shown with visible characters only.

### Security

- **ONNX Runtime telemetry is now switched off.** Official ONNX Runtime builds send usage telemetry
  to Microsoft by default (Windows TraceLogging, or HTTPS on other platforms). TTSNative now sets
  `ORT_DISABLE_TELEMETRY` and calls `disable_telemetry_events()` before Kokoro loads, so the
  "no telemetry" promise holds.
- **certifi 2026.10.19** in the server and the Chatterbox worker, fixing GHSA-6q48-6c7w-9gw2. It is
  one day old, so it comes in through a documented exception to the 14-day release cool-down.
- **Pillow 13.0.0** in the Chatterbox worker, fixing nine advisories in 12.3.0 (one critical, six
  high). The worker never opens images, so none was reachable; the release is four days old and also
  comes in through a documented cool-down exception.
- The optional Chatterbox worker moved to torch 2.11, transformers 5.11 and setuptools 84, clearing
  its open advisories; the one remaining, in code the worker never calls, is documented in
  [docs/security/supply-chain.md](docs/security/supply-chain.md).
- Voice model files are checked before every use; a damaged file is named, and Repair downloads only that file again.
- The speech engine's built-in usage reporting is switched off, so TTSNative sends no usage data.
- Security updates for the optional voice-cloning engine.
- Requests passed on by a proxy, tunnel or port forward are refused, and only a page opened as localhost or 127.0.0.1 counts as the person at this computer.
- A paired phone works only from the address it paired from and for 30 days at most (14 days unused); paired devices reach only an explicit list of features, and phone access turns itself off when the computer's network changes or after it slept.
- On Windows, phones can connect only on a network marked private; on macOS and Linux you confirm each time that it's a home network you trust.
- Other programs' use of the voices is off by default, needs a token shown once and stored only as a hash, refuses web pages, and has limits on length, size, rate and time per request.
- The switch the automated tests use to look inside the Windows app's window is no longer built into released versions, and a release can't be built with it.
- Security update for the optional voice-cloning engine.
- A request that reaches the computer's own address from another device is refused outright unless network mode is on; phones and tablets come in through LAN mode.

### Technical

- Web: features/music (Web Audio engine with fades, crossfades and sample-accurate loops; a session that follows PlaybackController; per-device `ltts.music` preference), features/mixer (audio mixer in PlayerBar: narration volume `ltts.narrationVolume`, music channel, room for sound effects), `PlaybackController.setVolume` and `state.volume`, lib/deviceSettings, ADR-18 and docs/architecture/background-music.md.
- Player: a sentence that plays to its end no longer reports a brief pause (the `pause` fired just before `ended` is ignored); the music, play button and lock-screen state all follow that status between sentences.
- 11 CC0/public-domain tracks as Opus/WebM loops in apps/web/public/music (13.3 MB) with CREDITS.md; library.json records sources, licences, edits and SHA-256; `npm run music:build` rebuilds them from the checked originals.
- Tests: engine, session, preferences, library-licence and UI tests; tests/e2e/music.spec.ts.
- Server: migration 14 (`folders`, `document_shelf`, `document_genres`, `document_tags`, `collections`, `collection_documents`; `CREATE TABLE IF NOT EXISTS` so parallel branches merge in any order), `documents/shelf.py`, `folders.py`, `collections.py`, `shelf_router.py` (`/api/library/*`, `PUT /api/documents/{id}/shelf`), library summaries carry `author`, `hasCover` and `shelf`; paired LAN devices may use `/api/library`.
- Verse: the `line` boundary (`structures.Boundary`, `audio.PAUSE_SECONDS`, `SegmentOut`), set by `html_text.BlockBuilder` for `<br>` inside a paragraph and carried by the HTML page extractor, the segmenter and the read-along EPUB export (`<br/>`). It applies to documents imported from now on; existing documents keep their sentence numbering, so bookmarks, styling and progress are untouched.
- Migrations 14–16 belong to this branch (1–13 are main's); the sound-effects branch takes 17 next (`docs/architecture/literary-library.md` section 2). `tests/test_db_migrations.py` upgrades databases at versions 1, 5 and 13.
- Web: `api/libraryQueries.ts`, `features/library/{LibraryRail,LibraryFilters,OrganizeDialogs,RailDialogs,views,vocabulary}`, the reader draws `<br>` after a `line` boundary. ADR-24 and ADR-25; `docs/architecture/literary-library.md`.
- Catalog: package data in `ltts/library/` (`catalog.json`, 25 text-only EPUBs, 22 covers, `CREDITS.md`, about 4 MB) checked against recorded SHA-256 hashes at load and built by `scripts/library/build_catalog.py` from `scripts/library/sources.json`; migration 15 (`bundled_documents`, `hidden_works`); `GET /api/library/works`, `POST …/{work_id}/open`, `GET …/{work_id}/cover`, `PUT …/{work_id}/hidden`, `GET …/credits`; `features/explore/`.
- Presets: `ltts/library/presets.py` (schema `ttsnative.immersive-preset/1`, 16-hex sentence-hash anchors shared with the sound-effects work, frozen music track ids), six presets in `ltts/library/presets/`, migration 16 (`document_presets`), the `speaker` sentence annotation kind the planner reads as a tagged line, `GET|DELETE /api/documents/{id}/preset` and `POST …/preset/apply`; `api/presetQueries.ts`, `features/reader/ReadingExperience.tsx`; `scripts/library/anchor_tool.py` prints anchors for writing presets.
- These features merged to main after 2.0.0 and are described for developers under Unreleased in CHANGELOG.md; this file carries them into the next release's notes and version.
- Server: an OpenAI-compatible local speech API under `/v1` (`POST /v1/audio/speech`, `GET /v1/models`, `GET /v1/voices`; `speech_api_*` settings); LAN mode (`lan/`: a second listener on one private address, pairing codes, device cookies, `lan/policy.py` allow-list, per-device limits, Windows network-category check); `SecurityMiddleware` refuses forwarding headers, loopback requests under a non-loopback Host, and changes without a loopback `Origin`; new routers for styling, document details, integrations (Audiobookshelf, encrypted `SecretStore`), speech API settings and LAN.
- Exports: resumable per-sentence working folders, an export queue (one running, four waiting) with disk-space checks, M4B and read-along EPUB 3 (ffmpeg), Audiobookshelf upload; `JobStatus.PAUSED`.
- Documents: HTML, FB2 and MOBI extractors, pinned web-page import, running-header/footnote/citation cleanup, speech marks (`{pause}`, `{voice}`, `{effect}`, `{style}`, `{sound}`, `{say}`), spoken-word counts; sentence styling, casting and document-scoped pronunciation rules.
- Voices: speaking styles with a kept previous expression, voice blends (`blend:` prefix), `.ttsvoice` sharing and preview (docs/reference/ttsvoice-format.md), fine-tuning (`voices/tuning.py`, ADR-16), smarter take checks and tiers; `ltts voice-ab` and `ltts voice-panel` for blind listening tests; worker engine revision `worker-5` (seeds, retries, polish and styles, then steady capped room tone; temperature 0.7, top-k 600 for Steady).
- Web: `public/sw.js` (app shell only, never `/api` or `/v1`) with a web app manifest, `ConnectionBanner`, an Exports page, LAN and speech API settings, high-contrast and forced-colours styles; `npm run start` reads `LTTS_API_PORT`; the website build adds a content security policy.
- Docs: ADR-11 to ADR-17, guides for the local speech API and the phone checklist, research notes (studio voice audit, engine comparison, voice quality, LAN HTTPS options), threat-model rows.
- `synthesis/english.py`: bounded regular-expression rewrites applied to English voices of every engine after the pronunciation dictionary, skipped for sentences that look like code or a formula; times, years and digit-by-digit numbers need context; idempotent. The spoken text is part of the audio cache key, so the sentences it changes render again once. 219 rule cases and path tests (dictionary precedence, written text and subtitles unchanged, playback, export, regeneration, preview and speech API saying the same words).
- `VoiceInfo.attribution` on the voices API; web types regenerated.
- `tests/perf/narration_benchmark.py` and `narration_corpus.json`: thirteen held-out passages read through the real synthesis path; cold and warm starts, memory, GPU and signal measurements with a recorded environment; refuses to write audio where Git would track it; blind listening packs.
- `tests/perf/g2p_compare.py` and `g2p_corpus.json`: a blind espeak-ng versus misaki comparison with catch trials, confidence intervals and a pre-registered decision rule (misaki is not installed in the app). Narrator programme proposal in `docs/legal/narrator-programme.md`. Research and proposals in `docs/research/voice-library.md`; `ltts voice-panel score --pair A,B` pairs voice ids that contain colons.
- Chatterbox worker: virtualenv 21.14.7 for CVE-2026-113725 (security exception; unreachable, as virtualenv is never run).
- uv 0.13.4 (security exception for GHSA-hq85-5cpj-mr62: a compromised root CA removed from uv's bundled store), verified against the published checksums; the installer bundles it.
- apps/desktop: Tauri 2 shell (single instance, window state, navigation allowlist, kill-on-close Job Object for the server, loopback port from 8770), splash screen and per-user NSIS installer with hooks; runtime assembled by scripts/desktop/build-runtime.mjs (python-build-standalone 3.12 via the pinned uv, hash-checked server packages, byte-compiled, Kokoro bundled); `npm run desktop:build`.
- Signed updates with tauri-plugin-updater (minisign) from GitHub Releases `latest.json`; Authenticode signing hooks ready for when a certificate exists.
- Server: `ltts serve --exit-with-stdin`, `LTTS_BUNDLED_MODELS_DIR` (read-only models, repair copies intact files), `LTTS_WORKER_PROJECT_DIR`, `LTTS_UV_PYTHON_DIR`, and no console windows for helper processes on Windows.
- Release tooling: change files (.changes/), `npm run change`, `release:status`, `release:prepare`, check-changes in CI, user-facing notes in docs/releases/ (backfilled for 1.0.0 and 2.0.0), build identifiers for development builds, and version files listed once (scripts/lib/version-files.mjs).
- Web: update notice, release history and What's new in Settings → About; website download and release history pages generated from docs/releases.
- Dependency updates past the 14-day cool-down, replacing Dependabot's proposals: tauri-plugin-updater 2.13.2 (Windows app), fastapi 0.142.4 (server), and the development tools @playwright/test 1.64.0 and knip 6.40.0. Held until 2026-10-29: github/codeql-action v4.39.0 (released 2026-10-15).
- Website build: one page per release (`releases/<version>/`, plus `releases/` for the latest), a title and canonical address per version, `%LATEST_*%` placeholders behind an `if:release` block, and a link check that follows the base URL into folders.
- apps/desktop: a `test-hooks` Cargo feature gates `--remote-debugging-port=N`; `build.mjs` compiles it only with `TTSNATIVE_TEST_HOOKS=1`, refuses it for a release version, and checks the binary for the switch text either way (`scripts/desktop/check-test-hooks.mjs`); the Desktop workflow sets it for its installer and update builds and checks a plain release build; release.yml leaves it unset. The app drops `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` from its environment at start.
- release.yml fails closed: the `release` environment must exist with a required reviewer, and both signing secrets must be present.
- Dependabot: a cargo entry for the Windows shell with a 14-day cool-down; `glib` (Linux-only, not compiled for Windows) is ignored so its security-update job stops failing.
- Chatterbox worker: virtualenv 21.14.10 for CVE-2026-113716, -113722 and -113724 (security exception; virtualenv is never run). Only virtualenv changes in the lock.
- The Windows app test checklist covers the release history one version at a time and the sidebar version link; the website's phone test covers the release history pages as well as the home page.
- CONTRIBUTING.md states the cross-surface consistency rule (app, website, documentation and release information change together), and the pull request template asks for it.
- The server tests run in parallel with pytest-xdist (one worker per CPU, at most eight; `-n 0` runs them serially, and `npm run test:inference` always does), taking well under half as long. Tests made deterministic for it: two parametrized cases named by zip bytes that embed the build time; the idle-unload test, which now waits for the watcher to release the worker lock; the speech API's log-secrets test, which now checks what the log handler writes (at debug and normal levels, with tests proving it catches a leaked token or text) instead of each record's clock and thread numbers; and two CLI tests that left the app's logging setup in place for later tests.
- CI runs the web unit tests in their own job beside the web checks, and Validate requires it.
- Desktop workflow: the installer and update-path jobs no longer wait for the shell checks; the installer job saves the Cargo and runtime caches right after its build (so a failing test still leaves them warm) and the update job only restores them; a lockfile change starts from the newest cache for the same toolchain; the Cargo cache leaves out the copied runtime and the built installer.
- Every CI and Desktop job has a timeout well above its real run time (30 minutes for CI jobs and the desktop shell checks, 45 for the installer job, 60 for the update path), so a hung job fails instead of running for GitHub's six-hour default.
- Website: a `<!-- if:released-X.Y.Z -->` block for a version that has no notes yet (the next release, before `release:prepare`) was left in place because no flag existed for it; such blocks are now dropped, so the published site never shows a card for an unreleased version.
- Website: a "Background music" feature card, gated on `<!-- if:released-2.1.0 -->`, so it stays out of the published site until GitHub lists 2.1.0 as released and appears on release day by itself. Local builds show it.
- Website: `<!-- if:released-X.Y.Z -->` blocks in `site/index.html` stay out of the published site until GitHub lists that version as a released version (`scripts/site/releases.mjs` `releasedFlags`), so a feature card can merge with its feature and appear on release day by itself. Local builds show them.
- The voice library report (`docs/research/voice-library.md`) now matches what was merged in #45: the narrowed English reading rules, the benchmark method (cold and warm starts, recorded environment, privacy) with the second run's measurements, the blind listening packs, the misaki decision rule fixed before listening, and a link to the narrator programme proposal. It no longer describes clips as heard, or Kokoro's run-to-run differences as inaudible: nobody has listened yet. The benchmark's README says the same.
- `SecurityMiddleware` applies per-route body caps (`ROUTE_BODY_CAPS`: voice-session import 600 MB, voice-profile import and preview 40 MB) above the general `max_upload_mb` and records a cut-off body in `scope["state"]` (`BODY_TOO_LARGE`), which the HTTP error handler answers with 413 `payload_too_large`; `_check_here` refuses non-loopback clients when `allow_network` is off; `safe_filename` suffixes Windows reserved device names; `plain_text` moves to `ltts.common` and is applied to paired device names.
- `npm run release:amend` folds change files that landed after a release was prepared into that version while it has no tag: `amendNotes` (releases.mjs) and `amendRelease` (changelog.mjs) append their entries to the matching sections of `docs/releases/X.Y.Z.md` and the `[X.Y.Z]` CHANGELOG entry, the change files are deleted and the version stays. `check-changes.mjs` accepts such an amendment pull request (same version, change files consumed and none added, none left, notes and entry in place, version untagged).

## [2.0.0] - 2026-10-19

A complete rebuild. v1 was a single Gradio script; v2 is a local-first document reader and voice
studio with a React UI and a hardened Python service. Nothing from v1 is required to upgrade — start
fresh with `npm install && npm run dev`.

### Added

- **Reader:** upload PDF, DOCX, EPUB, Markdown or TXT (or paste text), read along with sentence
  highlighting, navigate chapters/pages, resume where you left off, keyboard shortcuts and lock-screen
  media controls.
- **Progressive playback:** sentences are generated just ahead of the listener and cached, so long
  books start playing in about a second.
- **Voice Library:** 54 Kokoro voices with language, gender and upstream quality grades; compare voices
  on the same passage.
- **Voice Studio:** create a voice from a 10–20 s recording or an imported clip with live quality checks,
  explicit consent, a test generation, and permanent deletion (optional Chatterbox Turbo engine).
- **Export:** WAV or MP3, whole document or a chapter range, single file or one file per chapter with a
  playlist; interrupted exports resume using cached audio.
- **Settings:** theme, playback defaults, engine install/remove with sizes and hardware advice, storage
  usage and cache clearing, privacy summary, diagnostics and version information.
- **Engine updates:** when the voice-cloning worker's locked packages change (for example a security
  fix), existing installs show **Update available** and update in place with one click instead of a
  remove and reinstall.
- **One-command setup:** `npm run dev` provisions a checksum-verified `uv`, an isolated Python 3.12
  environment and the default voice model, then starts the API and UI together.
- Security hardening: loopback binding, Host/CSRF/cross-site checks, CSP, sandboxed document parsing,
  archive/XML attack defences, upload and processing limits, pinned and SHA-256-verified model downloads.
- Tests (pytest, Vitest, Playwright with real inference), CI workflows, documentation and license inventory.
- Releases: pushing a version tag checks it against the app version and this changelog, runs the full
  check suite, and publishes the source, the prebuilt web UI, CycloneDX SBOMs and `SHA256SUMS.txt`
  with signed build provenance.
- A user guide in the [wiki](https://github.com/carsonmcrae/local-tts-web-ui/wiki), kept in
  `docs/wiki/` and published automatically.
- A demo video recorded from the running app with its real narration, and a short showcase video whose
  voice-over is spoken by Local TTS (`docs/media/`, reproducible with `npm run media:demo` and
  `npm run media:promo`).
- Community files: code of conduct, support guide, issue labels and release-note categories.

### Changed

- Kokoro now runs in-process through `kokoro-onnx` 0.6 with the official v1.1 ONNX export instead of
  spawning the `kokoro-tts` CLI for every request.

### Removed

- Gradio UI, the "Text Prompts" folder workflow and batch mode (replaced by the library and export).
- AGPL-licensed transitive dependencies (PyMuPDF, EbookLib).

### Fixed

- PDFs without an outline produced no audio and no error in v1; text PDFs now always extract, and
  scanned PDFs are reported clearly.

## [1.0.0] - 2025

Initial Gradio prototype (`kokoro_tts_ui.py`), tagged `v1.0.0` at commit `1452251`. See
[docs/architecture/legacy-audit.md](docs/architecture/legacy-audit.md).

[2.13.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.12.0...v2.13.0
[2.12.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.11.0...v2.12.0
[2.11.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.10.0...v2.11.0
[2.10.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.9.0...v2.10.0
[2.9.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.8.0...v2.9.0
[2.8.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.7.0...v2.8.0
[2.7.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.6.1...v2.7.0
[2.6.1]: https://github.com/carsonmcrae/ttsnative/compare/v2.6.0...v2.6.1
[2.6.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.5.0...v2.6.0
[2.5.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.4.0...v2.5.0
[2.4.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.3.0...v2.4.0
[2.3.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/carsonmcrae/ttsnative/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/carsonmcrae/ttsnative/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/carsonmcrae/ttsnative/tree/v1.0.0
