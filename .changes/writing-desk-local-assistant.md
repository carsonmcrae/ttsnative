---
bump: minor
desktop: changed
browser: changed
phone: limited: quick Markdown import and reader corrections are available, and dictation depends on the phone browser's on-device recognition. Manuscript editing, host dictation, Markdown review, and assistant setup stay on the host computer
website: changed
docs: changed
---

## New

- Write and format a manuscript chapter by chapter, recover earlier drafts, and download the saved work in a choice of formats.
- Open the assistant to create manuscripts, find books, and use app commands immediately. Add an optional Ollama or llama.cpp model for writing help.
- Choose which optional voice and writing tools to set up when you install the Windows app.
- Dictate into Simple TTS or a manuscript chapter with the optional offline English transcription component. Windows x64 uses a verified prebuilt runtime. The macOS and Linux host browsers can build the pinned source with compatible development tools already installed.

## Improved

- Review and edit Markdown before import, then reopen its saved source to make a revised Library copy.
- Correct a speaker at the highlighted sentence and change the pause after a passage from the reader.
- Use everyday phrasing and partial titles in App commands, or type a slash to search and fill in supported commands.
- Back up before a Windows update with a verified library ZIP that keeps comments, drafts, recordings and export work on a separate drive. Save device preferences, including voice favorites and reader layout, alongside the ZIP.
- Enter a custom post-sentence pause up to 10 seconds, and save a draft directly from the unsaved-changes prompt before leaving.
- Keep document edit errors visible at the top of the edit dialog.
- Label new manuscript reading copies with the saved draft revision.

## Fixed

- Show recovery instructions and a GitHub issue draft with a matching error ID when dictation fails.
- Choose and test your dictation microphone in the editor. Device preference backups include the selected input.
- See which microphone is open, check its signal, and start or finish dictation with Alt+Shift+D in the editor.
- Windows desktop dictation loads the libraries it needs from the app so it can run on a clean PC without a separate system installation.
- Markdown line breaks now stay within their paragraphs and are respected in both reading and playback.
- Keep wrapped Markdown titles as a single heading when importing and exporting. Deliberate line breaks still work in headings and poetry.
- Let visitors start the Windows installer download with a button on the download page.

## Technical

- Store bounded manuscript history separately from shared chapter text and preserve it in database and portable backups.
- Separate local model adapters from the permission-aware application tools and verify local-only behavior before inference.
- Include the publication time and timezone in the website videos’ structured upload dates.
