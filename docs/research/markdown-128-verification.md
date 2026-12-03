# Markdown line breaks and poetry acceptance

Issue [#128](https://github.com/carsonmcrae/ttsnative/issues/128) describes single newlines and
two-space line breaks disappearing in the Windows reader. Blank lines should start a paragraph.
Reading and narration both need to reflect the distinction.

## Read-only comparison

Reviewed the parser, the existing extractor test update, the new regression file with nine cases,
the format wiki and the change note on [PR #132](https://github.com/carsonmcrae/ttsnative/pull/132/files)
at `c9945609cc6d46115453fa671dee9d7ef1bd9079`. The contributor's branch was used as a reference
through GitHub. The implementation and fixture in PR #131 were written independently.

| Area                          | PR #132                                                               | PR #131 after independent changes                                                                                                                                                                               |
| ----------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body line breaks              | Preserves single newline, two trailing spaces and trailing backslash. | Supports all three forms, groups lines in the same paragraph and distinguishes narration pauses.                                                                                                                |
| Blank lines, lists and quotes | Covers paragraph boundaries and continuation lines.                   | Existing path tests cover paragraph identity, list and quote continuations. New tests cover these paths with a real verse and address file.                                                                     |
| Empty image alt text          | Tests unreadable lines around visible text.                           | Adds tests for leading, interior and trailing empty-alt lines without adding dangling breaks.                                                                                                                   |
| Multiline headings            | Flattens multiline headings.                                          | Joins soft source wraps in the chapter title and keeps hard breaks explicitly marked by spaces or backslash. Reading exports and historical edits round-trip as one heading.                                    |
| File and revision workflow    | Covers normal raw Markdown upload.                                    | Exercises raw upload, unchanged Library review, edited preview, refresh, save, reopen, revised copy and reading export. Original bytes and the previous document’s annotations, progress and cast are retained. |

An ordinary Setext line wrap was previously a forced heading line break in TTSNative. The reading
export could duplicate part of the title or create a second section on reimport. The independent fix
uses the heading source’s meaning for both display and export. Explicit hard breaks remain where the
writer put them. This follows the distinction in the [CommonMark Setext rules](https://spec.commonmark.org/0.31.2/#setext-headings).

## Windows evidence

The [Tideglass verse fixture](../../tests/fixtures/documents/tideglass-verse.md) contains stanzas,
dialogue, an address, a wrapped title, and all three line-break forms. The test uses its actual bytes
through the standard file upload and through the preview and revision workflows. Previous document
bookmarks, anchored comments, cast assignments and the saved narration position were checked after
creating a revised copy. Both copies retained the original source for download.

On Windows, Chromium and the local Kokoro CPU engine advanced the reader through both stanzas.
The generated WAVs were compared to the same utterances rendered with no added pause. The measured
addition was 280 ms for an ordinary sentence boundary, 420 ms for each of the three line breaks, and
620 ms for a paragraph. This is automated Windows playback evidence. A signed installer and physical
audio-output check are part of separate release validation.

## Proposed response to Penguin

> Thanks, Penguin, for reporting this and putting together #132 and its regression tests. We used
> your cases to verify the fix in #131, including empty image lines, list and quote continuations,
> and wrapped headings. We also tested a real poem through both import paths and checked that
> narration distinguishes a line break from a new stanza. The upcoming release is planned to
> include this along with the Markdown preview and editor that keeps your original file. Once it’s
> available, I’d appreciate hearing how it handles your original document.

The response is a draft. Confirm the published release and Windows installer before closing #128.
