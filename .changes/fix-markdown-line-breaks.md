---
bump: patch
desktop: changed
browser: changed
phone: changed
website: unchanged
docs: changed
---

## Fixed

- Markdown files now keep their line breaks: a new line, two spaces at the end of a line or a backslash at the end of a line each start a new line when the document is shown and read aloud, and a blank line still starts a new paragraph.

## Technical

- `markdown_to_extraction` turns markdown-it soft and hard breaks into `Block.line_break` blocks instead of joining them with a space, so the segmenter's existing `line` boundary, the reader and Simple TTS text follow it; headings stay on one line.
