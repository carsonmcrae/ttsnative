# Reading documents

## Supported formats

| Format       | Extensions         | How it's read                                                                                                 |
| ------------ | ------------------ | ------------------------------------------------------------------------------------------------------------- |
| PDF          | `.pdf`             | Text PDFs. Lines are joined back into paragraphs; running headers, page numbers and footnotes are skipped.    |
| Word         | `.docx`            | Paragraphs and tables in document order; tables are read row by row. Macros and embedded objects are ignored. |
| EPUB 2 and 3 | `.epub`            | The book's files in reading order. Scripts and styles are ignored.                                            |
| Markdown     | `.md`, `.markdown` | Links are read as their text and images as their alt text. Code blocks are skipped with a short spoken note.  |
| Plain text   | `.txt`             | UTF-8, UTF-16 and Windows-1252 text.                                                                          |
| Pasted text  | none               | Treated like plain text.                                                                                      |

A file's contents must match its extension: a text file renamed to `.pdf`, for example, is refused.
Password-protected PDFs are refused too; remove the password and upload the file again.

TTSNative processes files on your computer and keeps the original so you can download it later.
For FictionBook (`.fb2` or `.fb2.zip`) and older unprotected Kindle books (`.mobi`), the Library
shows author and language when available. You can edit the author in the document's details.

Markdown line breaks stay inside a paragraph. Blank lines start another paragraph. See [Writing desk and Markdown review](../guides/writing-desk.md) to create a new manuscript or review a file before adding it.

## Limits

When you choose a file larger than 25 MB in the app, TTSNative warns that it may take longer to
process and need more disk space or memory. The upload can continue. If the disk is low on space, free
up space and try again. TTSNative extracts a PDF page by page and imports it as one Library item.
Plain text is read line by line. For scanned PDFs, review small ranges through **More import options
→ Review a scanned PDF**, then add the reviewed ranges as one item.

| Limit                    | Default                                    | Environment variable        |
| ------------------------ | ------------------------------------------ | --------------------------- |
| Extracted text           | 2,000,000 characters (about 330,000 words) | `LTTS_MAX_TEXT_CHARS`       |
| PDF pages                | 2,000                                      | `LTTS_MAX_PDF_PAGES`        |
| Documents in the library | 500                                        | `LTTS_MAX_DOCUMENTS`        |
| Time to process a file   | 90 seconds                                 | `LTTS_EXTRACTION_TIMEOUT_S` |

These limits apply during processing. Markdown, HTML and FB2 need a source size the parser can
handle in one pass, and archives are checked as they expand. Extremely large originals can also exceed
the library database's capacity for one file. See [Settings and
Models](Settings-and-Models#configuration) for how to change the processing settings. Web page imports
also have a separate download limit.

## Chapters, sections and pages

Each document is split into sections, which appear in the **Contents** list.

| Format            | Where sections come from                                                                                                                                                                                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PDF               | The PDF's outline (bookmarks), when it has at least two top-level entries. Each chapter starts at its heading line, even partway down a page. Pages before the first entry become "Opening pages". Without an outline, each page is a section ("Page 1", "Page 2" and so on). |
| DOCX              | Paragraphs styled Title, Heading 1 or Heading 2. Deeper headings are read as headings inside a section.                                                                                                                                                                       |
| EPUB              | Each file in the book's reading order, named from the table of contents (or its first heading).                                                                                                                                                                               |
| Markdown          | `#` and `##` headings. Deeper headings are read as headings inside a section.                                                                                                                                                                                                 |
| Text, pasted text | Short lines on their own that start with Chapter, Part, Book, Section, Prologue or Epilogue (such as "Chapter 3" or "Part Two"), or a Roman numeral on its own, such as "IV".                                                                                                 |

Within each section, the text is split into sentences (very long sentences are split into shorter
parts). Each one is generated, played and highlighted on its own, which is why the highlight always
matches what you hear. The reader also underlines the current word when Kokoro supplies timings
that can be aligned with the written English. Sentence highlighting works with every voice.

### Fixing a chapter

If a chapter starts in the wrong place, for example with the last lines of the previous chapter, or
has the wrong name, press **Adjust this section** above the text.

- **Title** renames the section.
- **Starts at** lists the end of the previous section and the start of this one. Pick the sentence
  the section should start with; the previous section then ends just before it. The first section
  always starts at the beginning of the document.

The change is saved with the document, and the player and the longer pause between chapters follow
it at once. Documents added before chapter detection improved can be fixed this way without
uploading them again.

## Scanned PDFs

TTSNative reads a PDF's text layer first. For pages with little or no text, it can use optional
optical character recognition (OCR) on the computer running TTSNative.

1. Follow the [Tesseract installation guide](https://tesseract-ocr.github.io/tessdoc/Installation.html)
   on the computer running TTSNative. Install the English language data (`eng`) or the language
   you need.
2. Make sure `tesseract --version` runs from a terminal. Add Tesseract's folder to your `PATH`, or
   set `LTTS_TESSERACT` to the full executable path. Restart TTSNative and upload the PDF.
3. Review the extracted text before listening or exporting. Faint scans, handwriting and complex
   layouts can have transcription or reading-order errors.

The default recognition language is English. Set `LTTS_OCR_LANGUAGE` to an installed Tesseract
language such as `spa`, or combine languages with `+` as in `eng+spa`. This setting controls text
recognition. Choose the reading voice separately in the player.

Uploads can recognize up to 20 scanned pages. For longer scans or to correct the text before adding
it, open **More import options → Review a scanned PDF** in the Library on the computer running TTSNative. Choose the PDF,
enter the first and last page numbers, and select **Preview pages**. Leave the last page blank to
review up to 20 pages starting at the first page you entered. Edit the text for each page. Use
**Add another range** to review more of the same PDF, and use **Reviewed range** to return to earlier
pages and check your edits. Choose **Add to library** to save all reviewed pages as one document in
their original page order. The imported text keeps its original page numbers and the original PDF
stays as it was.

You can review up to 32 ranges, within the normal PDF page and text limits. Keep the review open
until you save. Closing the dialog or restarting the app discards unsaved corrections.

On computers where Tesseract is unavailable, PDFs with selectable text still work. If only part of
the PDF is readable, TTSNative can import the available text and shows a warning about pages it
skipped. Recognition runs locally and TTSNative never downloads the engine or language files. A
paired phone can upload documents using the computer's Tesseract installation. Previewing and
editing recognized text takes place on the computer.

## Headers, page numbers and footnote markers

Printed pages repeat things that sound wrong read aloud. When a document is added, TTSNative looks
for them and skips them when reading. Nothing is deleted, and you can undo it.

- **Running headers and footers** (PDFs): a line at the top or bottom of the page that repeats on at
  least 40% of the pages, and on three pages or more, such as the book's title or
  "The Silent Harbour 57". The numbers in it don't matter.
- **Page numbers**: "12", "Page 12", "12 of 300", "- 12 -" or Roman numerals at the top or bottom of
  a PDF page, when they count along with the pages. In other formats, paragraphs that only say
  "Page 12", "12 of 300" or "- 12 -", when at least three of them count up through the document.
- **Footnotes** (PDFs): the lines a page ends with when they're set in noticeably smaller type than
  the text, sit below all of it, and start with a number or symbol ("1", "12.", "\*", "†") that marks a
  word on the same page ("ended.1", "war¹"). Each note is kept as a paragraph of its own after the
  page's text. A note continued from the previous page, or set in the text's own size, is read.
- **Footnote markers**: a superscript number after a word ("war¹") isn't spoken, though the word is.
  A number glued after punctuation ("ended.12") is left out only when the document has a Notes
  section, or a PDF footnote, holding that note.
- **Citation markers**: numbers in brackets after a word or a punctuation mark, such as "[12]",
  "[3, 4]", "[5–7]" or "[12, 15–17]", followed by a space, punctuation or the end of the sentence. The
  document must have a References or Bibliography section, or at least three of them.

It errs on the side of reading: PDFs of fewer than three pages get no header or page-number finds,
and years, measurements (20 m², 3.5 kg), decimals, list numbers, chapter numbers, chapter titles from
the PDF's outline, verse numbers and a heading that appears on a couple of pages are kept. Brackets
in code and mathematics are always read: `array[3]`, `x[i+1]`, `matrix[2][3]`, `list[-1]`, an
interval such as [0, 1], "returns [3]", a reference list's own "[1] Smith", and any sentence with
operators such as `=` or `+` in it, where superscripts aren't footnote markers either (a² + b² = c²).

Skipped sentences stay in the text, greyed out and labelled **skipped**. Playback and exports both
leave them out, and footnote and citation markers stay in the text too: only what's spoken changes. A
note at the top of the reader says what was skipped. Open it (**Review**) to see everything by reason
and choose any sentence to show it in the text, press **Read them all again** to undo the cleanup, or
**Skip them again** to put it back.

To skip any sentence yourself, select it, choose **Voice & effect** and press **Skip when reading**.
**Read this sentence** brings back a skipped one, including one the cleanup skipped. Sentences you
skip yourself stay skipped when you undo the cleanup.

The listening time on library cards and in the reader counts only what is read aloud, and changes as
soon as you skip a sentence, read one again or undo the cleanup.

Documents added before this version aren't searched again. Numbers in brackets such as "[12]" are now
read aloud in them (they used to be dropped, and array indexes with them); add a document again to
have its citation markers and footnotes found.

## Pasting text

**Paste text** in the Library opens a dialog with an optional **Title** and a **Text** box that counts
characters. **Add to library** saves it like any other document. Blank lines separate paragraphs; text
without blank lines is read one paragraph per line. Pasted text is stored only on your computer.

## Simple TTS

Open **Simple TTS** under **Documents**, or tap **TTS** on a paired phone. Paste up to 6,000
characters or open a short plain text (TXT), Markdown, text-based PDF, Word (DOCX) or EPUB file.
You can edit the text on the page before you play it. Search the same catalog as **Voices**,
including voices you imported or created in Voice Studio. Unavailable choices appear disabled.
Select **Preview voice** to hear a short sample without changing your draft.
Use **Play**, **Pause** or **Stop** to control playback.

Speech is generated on the computer running TTSNative. Your draft and opened file stay outside
the Library, and leaving the page clears the draft. Generated audio can stay in the local cache.
To keep a document and your place in it, add it from **Library**.

## Getting around

- **Contents.** On wide screens, the list of sections sits beside the text. On narrower screens, use
  the **Contents** button next to Play. A speaker icon marks the section being read. Choosing a
  section shows it and moves the playback position to its start.
- **Section pager.** The line above the text shows "Section N of M", with **Adjust this section**
  beside it (see [Fixing a chapter](#fixing-a-chapter)); the buttons below the text go to the
  previous and next section.
- **Click a sentence** to play from there (selecting text doesn't start playback).
- **Player bar.** Previous and next sentence, previous and next section, and the position slider.
- **Keyboard.** See [Keyboard Shortcuts](Keyboard-Shortcuts).

While narration plays, the reader follows it into the next section.

## Voices and effects

Give characters their own voices, and announcements, calls or broadcasts the sound they'd have:

- **Select any text** in the document and choose **Voice & effect** beside it. For the sentences you
  selected, pick a **Voice** (any built-in voice, for example a British or American accent, or one of
  your custom voices), an **Effect** (**Loudspeaker announcement**, **Telephone call**, **Radio**,
  **Large hall**, **Far away** or **Robot**) and, for custom voices, a **Sound before it** (a laugh,
  a sigh, a gasp…; experimental). When the sentences differ, **Keep as they are** leaves that choice
  alone. **Clear styling** returns them to the reading voice.
- **Pause after it** changes the gap after each selected sentence, including **No added pause**.
  Choose **The usual pause** to restore the default for those sentences.
- **Voices & effects** (above the text) chooses a **Dialogue voice** for quoted speech, styles or
  corrects the speaker for the sentence being read, and clears all styling.
- **Characters** in that same dialog lists speakers identified around English quoted
  speech. Tags can come before the quote, as in `Nicole asks, “Ready?”`, or after it, as in
  `“Ready?” asked Nicole.` Choose a voice for each character you want to cast. **Narrator reads
  the narration** keeps the surrounding text in your reading voice.
- Select text in one sentence and choose **Correct speaker** to open its quotes directly. Use
  **Review dialogue** in **Voices & effects** to review a chapter or the whole document. Both show
  who the app detected and nearby clues for uncertain quotes. Choose a
  character for the quote you want to correct, use the fallback **Dialogue voice**, or clear your
  override to use attribution again. Other quotes in the same sentence keep their speakers. The
  surrounding prose keeps the narrator when split dialogue is enabled or a quote is corrected
  individually. A voice explicitly set for the whole sentence still takes priority. Review
  corrections apply to playback and new exports.

Link a character's titles and names under **Character aliases**. For example, register “the
Lantern Keeper” as an alias for “Mira” when both identify the same person throughout a book.
Two characters can intentionally use the same voice, so voice choice does not link their names.
The app also uses a clear action beat in the same paragraph and contextual evidence from a
two-person exchange. Review uncertain lines in scenes with several possible speakers, and
[add your own dialogue tags](Settings-and-Models#dialogue-recognition) for recurring expressions.

Styled sentences are underlined with a soft tint; hover over one, or use a screen reader, to hear
how it's styled. A sentence's own voice comes first, then the character's voice, the dialogue voice
for quoted speech, and your reading voice. Exports use the same voices as playback. Deleting a
custom voice hands its sentences back to the reading voice.

## Narration rules

Open a book and choose **Reading settings → Narration rules → Add rule**. Pick a trigger and an
action, then save it for that book. You can edit, disable, or delete each rule. **Reset to defaults**
clears the automatic rules. **Preview rule** and **Preview ordinary** use the same sample and reading voice.

| Trigger            | Action                                                                             |
| ------------------ | ---------------------------------------------------------------------------------- |
| Bold text          | Adjust the pace of sentences containing bold text or emphasize the marked words.   |
| Italic text        | Adjust the pace of sentences containing italic text or emphasize the marked words. |
| Paragraph boundary | Add 0 to 10 seconds after a paragraph, including at the end of a section.          |
| Heading            | Add 0 to 10 seconds after a heading.                                               |

For bold and italic rules, **Emphasis** offers **None**, **Subtle**, and **Moderate**. The last two
raise the volume of the marked words when an English Kokoro voice can time them reliably. Pace is
independent and scales the whole sentence by 0.5× to 2× on Kokoro and Piper. Choose 1× to keep the
sentence’s selected pace while previewing emphasis. Kokoro keeps one continuous performance and
adjusts the volume using the voice's word timings. Piper keeps sentence pace and pause controls.
Chatterbox Studio Voice keeps its existing sentence-level delivery styles. Pauses work with every
voice.

Add one rule per trigger. A manual sentence style overrides automatic pace and emphasis. Bold wins
when both pace rules match or the same text is both bold and italic with emphasis enabled for both.
If different parts of one word have different emphasis levels, that word uses the stronger level.
An explicit sentence pause overrides a pause rule. Rules preserve the text, pronunciations, and cast.
Use [paragraph indentation](#paragraph-indentation) to change the reading layout.

New imports retain authored bold and italic formatting from Markdown, HTML, EPUB, and directly
formatted Word runs. Reimport older books to pick up missing formatting. Formatting from PDFs or
custom CSS falls outside these rules. Editing several formatted runs can drop uncertain matches.
Restoring the original text recovers its authored ranges.

Playback and new audio exports use the book's saved rules. Each export run uses the rule settings
it starts with. Resuming an export checks its saved clips against the current rules. Library
backups keep the rules with the book. A new or revised reading copy starts with its own defaults.

## Ignore part of a sentence in narration

Select a word, phrase, or symbol and choose **Ignore in narration**. In “She found [page 12] the
missing letter,” select “[page 12]” to hear “She found the missing letter.” Omitted text stays
visible, searchable, and available to copy and download. Playback and new audio exports omit it
from speech. For a whole sentence, use **Skip** in **Voice & effect**.

From a focused sentence, use **Shift + Right Arrow** to select from the beginning or
**Shift + Left Arrow** to select from the end. Press **Tab** to reach the selection tools.

Choose **Read aloud again** on marked text, or use the keyboard in the section's **Ignored text** list.
Omissions stay with the book in backups and on paired phones. Reimport starts a fresh copy. Pause an
active export before changing omissions. Edits around an unchanged sentence keep its omissions.
If an edit overlaps or makes an omission ambiguous, restore narration, edit, and select the new text.

## Fixing a word's pronunciation

When a voice says a name or word wrongly, select it in the text and choose **Fix pronunciation**
(offered for a word or a phrase of up to six words). In the dialog:

- **Say it as**: write the word the way it sounds. No phonetic symbols are needed: gnocchi →
  NYOH-kee, quinoa → KEEN-wah, Nguyen → Win. Join syllables with hyphens and put the stressed one in
  capitals; the voice reads it as one word and never spells the capitals out letter by letter. To
  have letters spelled, separate them with spaces (U S A).
- **Hear as written** and **Hear respelling** play the word and your respelling side by side in your
  reading voice, before anything is saved. The word is played exactly as written, ignoring any saved
  pronunciation.
- **Use it in**: **This document** (the default) or **All documents**. A word saved for this document
  wins over the one for all documents, here only. Saving for all documents replaces this document's
  own pronunciation of the word, so it says it the new way too.

If the word already has a pronunciation, the dialog starts from it. The text itself never changes,
only what is spoken: playback and exports both use the fix, and only the sentences containing the
word are generated again. A document's pronunciations are deleted with it. Every pronunciation is
listed, and can be changed, in [Settings → Pronunciation](Settings-and-Models#pronunciation).

## How English voices read numbers, money and abbreviations

Before an English voice speaks a sentence, a few things are rewritten the way a narrator would read
them, whichever engine the voice uses. Each rule applies only where the meaning is clear; anything
ambiguous is read as before.

- **Money**: £1,284.50 is "1,284 pounds 50", $1 is "1 dollar", €0.99 is "99 cents", $3bn is
  "3 billion dollars". Ranges ($5-10), other formats (€1.234,56) and ¥ are left alone.
- **Clock times**: after words such as "at", "from", "until" or "opens", or before AM or PM: 4:45 p.m.
  is "4 45 PM", 9:00 is "9 o'clock", 4:05 is "4 oh 5". Ratios (1:25), Bible verses (John 3:16), race
  times and scores are left alone.
- **Phone and account numbers**: read digit by digit, with a short pause between groups, when they
  start with + or 0 (020 7946 0321), follow the US pattern (555-123-4567), or follow a word such as
  "call", "account", "order" or "ISBN". Lists of numbers, scores and dates are left alone.
- **Years**: after words such as "in", "since", "before" or a month, when the next word shows it is a
  year: "in 1998 the firm" is "in nineteen ninety-eight the firm", but "in 1500 copies" stays a number.
  The 1980s are "the nineteen eighties", and citations such as (Smith, 1998) read the year.
- **Chapter numbers**: Chapter IV is "Chapter 4", and World War II is "World War 2". Lettered parts
  and appendices (Part C, Appendix I) are left alone.
- **Abbreviations**: Mr., Mrs., Ms., Prof., Lt., Col., Rev., Gen. and similar titles before a name;
  Dr. and St. as Doctor and Saint before a name, Drive and Street after a street name; Mt., Rd., Ave.,
  approx., dept., No. 5, e.g., i.e., vs., ft., lb., oz. and °C. "no." used as a word stays a word.
- **Code and formulas**: a sentence that looks like code or a formula (with =, <, >, braces, paths or
  function calls) is read exactly as before.

The text you see never changes, only what is spoken: highlighting, search, word counts and the
subtitles in an export all use the written text. Playback, exports, previews and the local speech API
all say the same thing. These rules apply to English voices only, and a pronunciation you save for a
word wins over them.

## Searching a document

Press the magnifying glass next to Play (**Search this document**) and type a word, name or phrase.
Results appear as you type, in reading order, each with its section and the words found marked. Case
and extra spaces don't matter. Choosing a result shows that sentence and moves the playback position
to it. The first 200 matches are listed, with the total count above them.

## Bookmarks and notes

- **Bookmark a sentence** while listening with the bookmark button in the player bar or the `B` key;
  press it again to remove the bookmark. Bookmarked sentences have a dotted underline in the text.
- **The Bookmarks tab**, next to **Contents** in the side panel (or in the **Contents** dialog on
  smaller screens), lists them in reading order. Choose one to jump back to it.
- **Notes.** **Add a note** (or **Edit note**) keeps up to 2,000 characters with a bookmark.
- **Export notes** saves every bookmark and note as a Markdown file, grouped by section.

Bookmarks are stored with the document on your computer, are deleted with it, and stay on the right
sentence when you [fix a chapter](#fixing-a-chapter).

## Sleep timer

The moon button in the player bar stops playback after 5, 10, 15, 30, 45 or 60 minutes, or at the end
of the section being read. While a timer runs, the button shows the minutes left (or "End of
section"). Playback always stops between sentences, ready to carry on from the next one; **Off**
cancels the timer.

## Sentence repetition

For close listening or language practice, choose **Settings → Playback → Play each sentence**.
Select one, two, three or five plays before narration moves to the next sentence. The choice applies
in the current window. An expired sleep timer takes priority, and exported audio uses one play per
sentence.

## Background music and the audio mixer

The sliders button in the player bar opens the audio mixer: the narration's volume and, beneath it,
background music that plays quietly under the narration once you turn it on. See
[Background Music and the Audio Mixer](Background-Music).

## Reading text

Settings → Appearance changes how the text looks on this device: **Text size** (Small to Extra
large), **Line spacing** (Compact, Normal, Relaxed), **Typeface** (Serif or Sans serif) and **Letter
and word spacing** (Normal or Wider, which many readers with dyslexia find easier), with a preview.
**Contrast → High** darkens text and lines and outlines the sentence being read; it also turns on by
itself when your system asks for more contrast. In Windows high-contrast themes the app uses your
theme's colours. **Playback highlighting** lets you choose sentence and individual-word tracking,
sentence highlighting alone, or turn visual highlighting off. Word tracking uses measured timings
where the voice provides them.

### Paragraph indentation

Turn on **Reading settings → Indent paragraphs** to set the book's first-line indent default on this
device. On the computer running TTSNative, choose **Edit text** in the reader, select a paragraph,
set **Paragraph indentation**, and choose **Save edit**.

While editing reading text, **Tab** indents the paragraph and **Shift+Tab** removes its indent.
Press **Escape**, then **Tab** or **Shift+Tab**, to move to other controls and keep the edit.

- **Use book default** follows **Indent paragraphs** on the device where you read.
- **Indent** indents the first line even with the book default off.
- **No indent** keeps the first line flush even with the book default on.

Individual choices stay with the book, including on paired phones and in backups. Splitting a
paragraph passes its choice to the new paragraphs. Removing a paragraph removes its choice.
Undoing a split in **Edit history** restores the previous paragraph and indentation. Restoring the
original text returns restored paragraphs to **Use book default**. For automatic pauses after
paragraphs, use [narration rules](#narration-rules).

## Resume

Your position in each document is saved automatically as you listen. Library cards show how much
you've heard ("New" if you haven't started), and the **Continue listening** card offers **Resume** for
your most recent unfinished document. Opening a document puts you back where you stopped; press
**Resume** to carry on.

Hover over the player or move keyboard focus to it to reveal the resize grip and **Close reader**.
On a touchscreen, both controls are visible. Select **Close reader** in the top-right corner and
confirm to save your current sentence and close the book.

On a new device, the player starts at the largest size that fits. Drag the grip down or scroll down
over it to shrink the player, or focus **Player size** and use the arrow keys. TTSNative remembers
the size you choose on that device.

## Playback speed and speaking pace

TTSNative has two ways to change how fast you hear the text:

|                 | Playback speed                                                   | Speaking pace                          |
| --------------- | ---------------------------------------------------------------- | -------------------------------------- |
| What it changes | How fast the audio plays; pitch is preserved                     | How quickly the voice itself speaks    |
| Range           | 0.75×, 0.9×, 1×, 1.1×, 1.25×, 1.5×, 1.75×, 2×                    | 0.70× to 1.40×, in steps of 0.05       |
| Where           | Speed button in the player bar, `[` and `]`, Settings → Playback | Settings → Playback                    |
| Applies to      | Every voice                                                      | Kokoro voices                          |
| When it applies | Immediately                                                      | New audio is generated at the new pace |

## Your library

With more than one document, the Library has a search box for titles, authors, file names and tags.
Open **Filters & sort** to filter by **Genre**, **Type** or **Progress**. Choose **Last read or added**
(the default), **Title**, **Author**, **Date added** or **Least listened** to change the sort order.
TTSNative remembers the sort on this device.

The rail on the left (the **Show** list in narrow windows) shows **All documents**, **Continue reading**,
**Favorites**, **Recently added**, your **Collections** and your **Folders**:

- **Folders** hold documents the way folders on a disk do, nested as deep as you like. Deleting a
  folder never deletes documents: they move to the folder above. Drag a document onto a folder, or
  use **Move to folder…** from its menu.
- **Collections** gather documents from anywhere in your folders; a document can be in several
  collections at once. Deleting a collection only forgets the grouping.
- **Favorites** is the star on a card.
- **Details** (from a card's menu) set a document's **type** (novel, short story collection,
  poetry, essay, memoir…), its **genres** and your own **tags**. Tags match without regard to case.

The counts and action buttons use the same columns in every group. In narrow windows, select
**Organize** to open the folder and collection actions.

**Select** turns on a checkbox on every card so you can move, tag, favorite, collect or delete
several documents at once.

## Included books

Turn on **Included books** in Settings on the computer to show **Explore** in the Library. Source
installations already have the books for offline use. On the packaged Windows app, choose **Download
and read** on any book to download that individual EPUB from the published catalog on GitHub and
verify it against the catalog's checksum. The app keeps the downloaded book in your data folder.

Explore offers 25 public-domain works grouped by kind, each with its cover, description, content notes and where its
rights stand: every book is public domain in the United States, and each card says where else it is
known to be free from the author's death year, naming the countries where a longer term still runs. **Read**
adds a book to your library, where it behaves like any other document (progress, bookmarks, voices,
export); **Continue** opens it again. **Hide** removes a book from Explore without touching your
library, and **Show hidden books** brings it back. **Where these books come from** names each edition
and source.

Choose **Remove download** on a book's card on the computer, or remove all downloaded book files in
Settings to free the EPUB cache. Books already added to your library keep their text, progress,
bookmarks and voice settings. **Continue** opens that library copy. **Download and open** restores
the EPUB and opens the same book. Turning Included books off hides Explore and leaves your library
and downloaded files available for later.

## Reading experiences

Six of the included books come with a curated cast. In the reader, **Reading experience** offers:

- **Standard**: your reading voice throughout.
- **Multi-voice**: the book's suggested reading voice, each character in their own voice (Alice,
  the White Rabbit, the Hatter and the Queen; Scrooge, Marley and the Cratchits; Holmes and
  Lestrade; Elizabeth, Jane and Darcy…) and a few lines the analysis can't attribute given to their
  speaker, such as the Raven's "Nevermore". Only voices installed on this computer are used; a
  character whose voice isn't installed is listed as such and keeps the dialogue voice.
- **Immersive**: the voices, the book's sound effects placed in the Sounds panel, and the
  recommended music track chosen for this device. The panel says how many effects it placed; sound
  effects and music still stay off until you turn them on in the player.

Choosing **Standard** again takes out exactly what the experience set; voices you gave characters
yourself, your own sentence styling and the sound effects you placed, accepted or adjusted stay (an
effect the experience placed becomes yours once you adjust it; one you removed stays gone until you
choose the experience again). **Use this voice** hands the suggested reading voice
to the player. **Use this track** makes the recommended background music track, at its suggested
level, this device's choice in the player (Immersive does the same); music still stays off until you
turn it on there, and never starts on its own.

## Exporting a document

On the computer running TTSNative, open a library document and choose **Export document** in
the reader. Save the reading text as Word, plain text, Markdown or printable HTML. Choose
**Original imported file** to download the retained source when it is available.

**Exports → Documents** lists recent prepared downloads. Use it to find a document and open it
again. Downloaded files are saved by the browser or desktop app. For a PDF, choose **PDF through
print**, then **Save as PDF** in the system print dialog. The system dialog controls the destination.

## Deleting a document

Open the document's menu on its card in the Library, choose **Delete…** and confirm; with several
documents selected, **Delete** in the selection bar removes them together. The document, its reading
progress, bookmarks and every choice made for it (voices, sentence styling, sound effects) are
permanently removed from your computer. An included book can be opened again from Explore.
