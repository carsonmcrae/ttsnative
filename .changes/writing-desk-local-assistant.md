---
bump: minor
desktop: changed
browser: changed
phone: limited: quick Markdown import and reader corrections are available while manuscript editing, Markdown review, and assistant setup stay on the host computer
website: changed
docs: changed
---

## New

- Write a manuscript chapter by chapter, listen to a saved draft, and export it as Word or Markdown.
- Use an optional local writing assistant to draft or revise text with Ollama on the computer running TTSNative.
- Choose which optional voice and writing tools to set up when you install the Windows app.

## Improved

- Review and edit Markdown before import, then reopen its saved source to make a revised Library copy.
- Correct a speaker at the highlighted sentence and change the pause after a passage from the reader.

## Fixed

- Markdown line breaks now stay within their paragraphs and are respected in both reading and playback.

## Technical

- Keep authored chapters in SQLite with revision checks and include them in database and portable backups.
- Use a loopback-only Ollama connection with verified cloud-disabled status and explicit text sharing.
- Include the publication time and timezone in the website videos’ structured upload dates.
