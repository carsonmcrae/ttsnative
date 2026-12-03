# Narration rules

## Create or preview a rule

Open a book and choose **Reading settings → Narration rules → Add rule**. Pick a trigger and an
action, then save it for that book. You can edit, disable, or delete each rule. **Reset to defaults**
clears the automatic rules. **Preview rule** and **Preview ordinary** use the same sample and reading voice.

## Choose how the voice reads

| Trigger            | Action                                                                    |
| ------------------ | ------------------------------------------------------------------------- |
| Bold text          | Adjust the pace of the whole sentence when it contains bold text.         |
| Italic text        | Adjust the pace of the whole sentence when it contains italic text.       |
| Paragraph boundary | Add 0 to 10 seconds after a paragraph, including at the end of a section. |
| Heading            | Add 0 to 10 seconds after a heading.                                      |

On Kokoro and Piper, bold and italic rules scale the sentence’s selected pace by 0.5× to 2×.
Choose 1× to keep the selected pace. Pauses work with every voice.

## How rules interact

Add one rule per trigger. A manual sentence style overrides automatic pace. Bold wins when both
pace rules match the same sentence. An explicit sentence pause overrides a pause rule. Rules
preserve the text, pronunciations, and cast.
Use [paragraph indentation](Reading-Documents#paragraph-indentation) to change the reading layout.

## Supported formatting

New imports retain authored bold and italic formatting from Markdown, HTML, EPUB, and directly
formatted Word runs. Reimport older books to pick up missing formatting. Formatting from PDFs or
custom CSS falls outside these rules. Editing several formatted runs can drop uncertain matches.
Restoring the original text recovers its authored ranges.

## Exports, backups, and reading copies

Playback and new audio exports use the book's saved rules. Each export run uses the rule settings
it starts with. Resuming an export checks its saved clips against the current rules. Library
backups keep the rules with the book. A new or revised reading copy starts with its own defaults.
