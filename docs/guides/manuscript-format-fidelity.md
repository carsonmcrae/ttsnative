# Writing Desk history and format fidelity

## Saved history and recovery

Writing Desk shows the creation date, last edit time, chapter and word counts, and the current
revision. For drafts edited before history was introduced, the **first known save** is the earliest
date TTSNative can verify. A revision records the chapter order, chapter names, author, and text.
Comparing revisions reads the saved snapshots. Restoring an earlier revision creates a new current
revision and retains the one it replaced.

TTSNative keeps the current draft and up to 39 earlier revisions for each manuscript. A 32 MiB
historical text target can reduce that history window for large edits. TTSNative always keeps the
previous revision. Unchanged chapter text is shared between archived revisions. These saved
chapters and revisions are part of SQLite checkpoints and portable backups.

Autosave stores edited text after a brief pause. A browser can also retain unfinished changes
until the next durable save. That short-term recovery buffer belongs to that browser and does not
travel with portable backups. If another window saved first, Writing Desk offers recovery without
overwriting the newer revision.

## Markdown import matrix

TTSNative extracts CommonMark into readable paragraphs. Both the preview and the reader show an
ordinary newline in body text as a line break. The original upload remains available as a
byte-for-byte download.

| Input                                                      | Preview and reader                                                                                                                      |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Single newline, two-space hard break, backslash hard break | All three start a new line within a body paragraph. They use the same shorter narration pause.                                          |
| Blank line                                                 | Starts a paragraph with a longer narration pause.                                                                                       |
| H1 and H2, smaller headings                                | H1 and H2 start sections. Smaller headings stay within their section.                                                                   |
| Multiline Setext headings                                  | Ordinary wraps join into one title. Two spaces or a backslash keep a line break within that heading.                                    |
| Bold and italic                                            | Read as the enclosed words. The original formatting syntax stays in the Markdown source.                                                |
| Nested, numbered, and bulleted lists                       | Read the items in order as prose. Nesting and list markers stay in the source.                                                          |
| Blockquotes                                                | Read the quote's words with its internal line breaks.                                                                                   |
| Links and images                                           | Use the link label or image alt text. The importer does not fetch the targets.                                                          |
| GitHub-style pipe tables                                   | Library imports retain pipe rows as source text. Writing Desk HTML, EPUB, and Word exports can build tables from Markdown chapter text. |
| Fenced or indented code blocks                             | The reader announces an omitted code block. The source remains available.                                                               |
| Horizontal rule                                            | Acts as a structural divider with no spoken label.                                                                                      |
| Escaping, entities, Unicode, mixed line endings            | Read as text using Markdown escaping and the same paragraph and line-break rules.                                                       |
| YAML front matter                                          | Stays in the source. The importer does not interpret it as manuscript metadata.                                                         |
| Long documents                                             | The preview shows a bounded sample. The imported document and original download retain the full file within the upload limits.          |
| Malformed Markdown and raw HTML                            | Unrecognised syntax is text. Raw HTML is disabled.                                                                                      |

Tests compare a mixed-line-ending file against its downloaded source and re-import it. Other
tests cover the visual preview, distinguish line and paragraph pauses in generated audio, and
check that a revised source copy leaves the original Library item intact.

## Manuscript downloads

The **Download** menu exports the latest saved revision, including its chapter order. Save pending
edits before downloading. Title and author can be included separately where the format allows.
The optional contents page lists chapter names. EPUB always includes navigation metadata.

| Format     | Formatting and limitations                                                                                                                                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Word       | Native headings, bold and italic runs, lists, and basic tables. Optional page breaks separate chapters. Nested list indentation is capped at three native Word list levels. Image alt text and link labels remain readable text.               |
| Markdown   | Keeps the chapter markup, including line-break markers, links, and images. A title and chapter headings can be generated around the source.                                                                                                    |
| HTML       | A self-contained document with headings, paragraphs, emphasis, nested lists, blockquotes, and tables. Optional print styling adds chapter breaks. Images appear as alt text so opening the file does not fetch images. Links remain clickable. |
| EPUB       | A real text EPUB 3 file with ordered XHTML chapters, Unicode and book metadata. It carries the same safe markup as HTML. Images appear as alt text and narration audio is a separate export.                                                   |
| Plain text | Chapter headings, prose, and readable list entries. Styling becomes plain text.                                                                                                                                                                |

Word files were reopened to check formatting and chapter breaks. EPUB files were opened as packages
to check their metadata and XHTML, then imported into TTSNative to check the chapter order.

PDF download is unavailable. TTSNative currently has a PDF reader and no cross-surface PDF writer
that can preserve the manuscript formatting. Printing the HTML file through a system PDF printer
remains a separate operation.
