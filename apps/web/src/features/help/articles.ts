// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Versioned, offline help for the reader and its most common workflows.
 * Scope: Stable article IDs, searchable terms, original examples, and the controls used by live guides.
 * Does NOT belong: Navigation side effects, model installation, or tutorial progress.
 */

export const HELP_REVISION = 1;
export interface GuideTarget {
  route: string;
  selector: string;
  label: string;
}

export const GUIDE_TARGETS = {
  uploads: { route: '/library', selector: 'button', label: 'Upload documents' },
  ocr: { route: '/library', selector: 'button', label: 'Review a scanned PDF' },
  voices: { route: '/voices', selector: 'label', label: 'Search voices' },
  studio: { route: '/studio', selector: 'h1', label: 'Voice Studio' },
  dialogue: {
    route: '/settings#dialogue',
    selector: 'fieldset',
    label: 'Dialogue recognition settings',
  },
  pronunciation: {
    route: '/settings#pronunciation',
    selector: 'fieldset',
    label: 'Pronunciation settings',
  },
  appearance: { route: '/settings#appearance', selector: 'fieldset', label: 'Appearance settings' },
  playback: { route: '/settings#playback', selector: 'fieldset', label: 'Playback settings' },
  exports: { route: '/exports', selector: 'h1', label: 'Exports' },
  books: {
    route: '/settings#included-books',
    selector: 'fieldset',
    label: 'Included books settings',
  },
  phones: { route: '/settings#lan', selector: 'fieldset', label: 'Phones & tablets settings' },
  about: { route: '/settings#about', selector: 'fieldset', label: 'About settings' },
} as const satisfies Record<string, GuideTarget>;

export type GuideId = keyof typeof GUIDE_TARGETS;

interface HelpArticle {
  id: string;
  title: string;
  summary: string;
  terms: string;
  steps: readonly string[];
  target: GuideId;
  example?: string;
  related: readonly string[];
}

export const HELP_ARTICLES: readonly HelpArticle[] = [
  {
    id: 'importing-documents',
    title: 'Add a document to the Library',
    summary: 'Upload, drag in, paste or import a document and keep your place between sessions.',
    terms:
      'upload file book import drag drop multi batch text clipboard PDF Word EPUB Markdown MOBI FB2 HTML webpage Open with',
    target: 'uploads',
    steps: [
      'In Library, choose Upload documents or drag files onto the page. You can select several files together.',
      'Use Paste text for a short passage. On the host computer, Import a web page accepts a public web address.',
      'Open a document to read it. Use Library filters, collections, folders or Favorites to find it again.',
    ],
    example:
      'Choose a PDF and an EPUB together. Their individual import results tell you which ones are ready to open.',
    related: ['reading-and-listening', 'scanned-pdfs', 'included-books'],
  },
  {
    id: 'reading-and-listening',
    title: 'Read, listen and find your place',
    summary: 'Play from a sentence, move through chapters, search a book and save bookmarks.',
    terms:
      'play pause listen narrator chapter heading contents bookmark note continue resume sleep timer text reading position audio',
    target: 'playback',
    steps: [
      'Open a document in Library. Choose Play to resume, or select the sentence where you want the narration to start.',
      'Open Contents to jump to a section or bookmark. Search this document finds a word or phrase across sections.',
      'Use the player to change speed, start a sleep timer, or mix background music and sound effects where available.',
      'In Settings → Playback, use Play each sentence to repeat a passage before the player advances.',
    ],
    example: 'Choose two plays per sentence for listening practice.',
    related: ['appearance-and-highlighting', 'voices', 'audiobook-exports'],
  },
  {
    id: 'dialogue-tags',
    title: 'Dialogue tags and custom speaker phrases',
    summary: 'Tell TTSNative how a manuscript attributes speech, then check who reads each quote.',
    terms:
      'tag tags attribution speaker said says dialogue speech verb murmurs whispered adverb present tense past tense custom fiction novel author quote recognition',
    target: 'dialogue',
    steps: [
      'A dialogue tag identifies who speaks a quote. In “Wait for me,” the Lantern Keeper whispers, the phrase the Lantern Keeper whispers links the quote to that character.',
      'TTSNative considers where the quote, speech verb and speaker appear. A verb like calls can describe an ordinary action elsewhere. An action beat can give a clue without settling the speaker.',
      'Open Settings → Dialogue recognition. Under Extra dialogue tags, enter a short verb or phrase as you use it. Use Change or Remove to manage it under Saved dialogue tags.',
      'Clear custom dialogue tags clears the extra words for the shared library after you confirm. Built-in dialogue recognition stays active.',
      'Open the manuscript and choose Voices & effects → Review dialogue. Search a quote or name, filter to a chapter or unassigned lines, and check the surrounding text before assigning a speaker.',
      'Use Voices & effects to assign an installed voice to a character. Keep Narrator reads the narration on if the narrator should continue reading the surrounding prose.',
    ],
    example:
      'Try confides softly as a custom phrase. Enter the verb or short phrase without a character name or quotation. Keep uncertain action beats for review.',
    related: ['character-casting', 'pronunciations', 'audiobook-exports'],
  },
  {
    id: 'character-casting',
    title: 'Assign voices to characters',
    summary: 'Review dialogue, identify recurring speakers and use a saved cast in another book.',
    terms:
      'cast character aliases actor narrator audiobook review unresolved correction series preset voice assign fantasy fiction',
    target: 'dialogue',
    steps: [
      'In a document’s Voices & effects panel, assign a voice to each character and choose a fallback dialogue voice.',
      'Use character aliases when different names mean the same person. Keep generic titles distinct when they could refer to several people.',
      'In Review dialogue, check the chapter and neighboring sentences, preview the current voice plan, or jump to a passage. Choose a speaker when sure. Undo correction and Redo correction apply to the open review.',
      'Save a cast preset for a later book. Check matches and suggested speakers before exporting, especially around scene breaks.',
    ],
    example:
      'Use a distinctive nickname as an alias. Leave “the guard” unassigned if different guards speak in different chapters.',
    related: ['dialogue-tags', 'audiobook-exports', 'voices'],
  },
  {
    id: 'pronunciations',
    title: 'Fix how a word is pronounced',
    summary: 'Keep the original text and teach the reading voice a sounds-like spelling.',
    terms:
      'pronunciation mispronounce phonetic sounds like dictionary name word accent spell correction speech',
    target: 'pronunciation',
    steps: [
      'Select a word or short phrase in the reader and choose Fix pronunciation. Type a spelling that sounds the way you want it read.',
      'Compare the original and corrected samples before saving. Save the rule for this document or for the whole library.',
      'Open Settings → Pronunciation to search, edit or remove saved rules. Use case matching if uppercase letters should sound different.',
      'On the host computer, use Dictionary tools to download library-wide rules as JSON and import them on another TTSNative installation. Import keeps existing rules and skips duplicates.',
      'Use Clear library dictionary to remove all library-wide rules after reviewing the count. Download a copy first if you want to restore them later. Rules for a single document stay with it.',
    ],
    example:
      'For a character named Siofra, try SHEE-frah and preview the result in the voice used for that book.',
    related: ['character-casting', 'reading-and-listening'],
  },
  {
    id: 'audiobook-exports',
    title: 'Export an audiobook or several books',
    summary: 'Save narration for other players and manage jobs that take longer to finish.',
    terms:
      'export audiobook batch queue download mp3 m4b wav epub chapters resume pause cancel metadata cover subtitles ffmpeg',
    target: 'exports',
    steps: [
      'In the reader, open Export audio and choose a format and chapter range. Use audiobook details for the title, credits and cover.',
      'For a batch, select documents in Library and choose Export selected. Review the formats and the result for each document.',
      'Go to Exports to track progress, pause or resume a job, and download a finished file. M4B needs local FFmpeg on the host computer.',
    ],
    example:
      'Choose MP3 for broad player support or M4B to keep chapter navigation in a compatible audiobook player.',
    related: ['character-casting', 'voices', 'reading-and-listening'],
  },
  {
    id: 'voices',
    title: 'Find and compare reading voices',
    summary: 'Filter the catalog, preview the same passage and choose your reading voice.',
    terms:
      'voice voices Bella Kokoro Piper Kristin Norman rating grade female male language accent narrator install model engine compare blend',
    target: 'voices',
    steps: [
      'Open Voices and search by name, language or engine. Filter by language, availability or published grade, or sort by name or grade.',
      'Enter a comparison passage and choose Preview on any ready voice. Choose Use for reading to make that voice your default.',
      'To download optional voices, open Settings → Engines & models on the host computer. Ungraded voices have no comparable published grade.',
    ],
    example:
      'Search for Bella and preview the same paragraph in Bella and Heart to compare pacing and emphasis.',
    related: ['voice-studio', 'appearance-and-highlighting', 'character-casting'],
  },
  {
    id: 'voice-studio',
    title: 'Make a custom voice in Voice Studio',
    summary: 'Use a recording you have permission to use, and choose how to build your voice.',
    terms:
      'studio voice cloning clone microphone recording consent licence sample custom voice Chatterbox matched',
    target: 'studio',
    steps: [
      'On the host computer, open Voice Studio and choose Create voice. Record yourself or someone who has explicitly agreed.',
      'Follow the recording guidance and preview the result. A matched voice is ready without downloading the optional cloning engine.',
      'If the cloning engine is available later, a saved recording can be used to make a cloned voice. Your Studio voices appear in Voices.',
    ],
    related: ['voices', 'phone-and-tablet'],
  },
  {
    id: 'scanned-pdfs',
    title: 'Recognize and review a scanned PDF',
    summary:
      'Extract text from image-only pages locally and correct it before adding it to Library.',
    terms:
      'OCR scanned image screenshot photos blurry text recognition Tesseract PDF headers footnotes mixed scanned pages',
    target: 'ocr',
    steps: [
      'Install Tesseract and the recognition language you need on the host computer, then restart TTSNative. PDFs with selectable text work without it.',
      'In Library choose Review a scanned PDF. Select the file and page range, preview the pages, and read any warnings.',
      'Correct text before choosing Add to library. Shaded, multi-column or handwritten pages may need extra review. The original PDF remains unchanged.',
    ],
    related: ['importing-documents', 'pronunciations'],
  },
  {
    id: 'appearance-and-highlighting',
    title: 'Customize the reading view and highlighting',
    summary: 'Adjust reading text, theme, contrast, tracking and Windows app zoom.',
    terms:
      'accessibility dyslexia font typography spacing zoom high contrast dark light karaoke follow word sentence highlight visual tracking',
    target: 'appearance',
    steps: [
      'In Settings → Appearance, try the themes, higher contrast, text size, spacing or typeface with the preview.',
      'Choose sentence and words, sentence only, or no playback highlighting. Word tracking appears when the engine provides reliable timing.',
      'Use App zoom or Ctrl+plus, Ctrl+minus and Ctrl+0 in the Windows application. In a browser, use the browser’s zoom controls.',
    ],
    example:
      'Choose sentence-only tracking and relaxed line spacing if word-by-word motion is distracting.',
    related: ['reading-and-listening', 'phone-and-tablet'],
  },
  {
    id: 'included-books',
    title: 'Download or remove included books',
    summary: 'Enable the public-domain catalog and manage titles stored on the host.',
    terms:
      'included books classics public domain explore download redownload space remove hide cache credits library',
    target: 'books',
    steps: [
      'On the host computer, open Settings → Included books and turn on access to the collection.',
      'Use Explore included books to open or download a title. Check the credits to see where each edition came from.',
      'Remove downloaded originals when you need space. An imported Library copy and its progress are managed separately.',
    ],
    related: ['importing-documents', 'reading-and-listening'],
  },
  {
    id: 'phone-and-tablet',
    title: 'Read on a phone or tablet',
    summary: 'Pair another device on a private network and listen from the same library.',
    terms:
      'LAN network Android iPhone iOS Safari Chrome QR pairing HTTPS PWA share tablet revoke phone certificate offline',
    target: 'phones',
    steps: [
      'On the host computer choose Settings → Phones & tablets and turn on LAN mode on a private network.',
      'On your phone open the address or scan the QR code. Enter the temporary pairing code and open a book from Library.',
      'Remove access from the paired device list. Installing the Android web app and sharing files into it needs trusted HTTPS and a supported browser.',
    ],
    related: ['importing-documents', 'reading-and-listening'],
  },
  {
    id: 'automation-and-privacy',
    title: 'Use TTSNative locally and control access',
    summary: 'Understand what stays on the computer, local automation, updates and maintenance.',
    terms:
      'privacy offline CLI MCP AI agent API protocol settings reset update diagnostics about token automation',
    target: 'about',
    steps: [
      'Your library and generated audio stay on the host computer. Downloads, web imports and Audiobookshelf transfers are actions you choose.',
      'In Settings, check Privacy, Speech API or About to review access. Keep credentials private and grant assistants only the operations they need.',
      'About shows the current version, diagnostics and release history. Restore defaults resets preferences. Use the separate confirmations in Pronunciation and Dialogue recognition to clear custom rules and tags.',
    ],
    related: ['phone-and-tablet', 'appearance-and-highlighting'],
  },
];

export function helpArticlePath(id: string): string {
  return '/help/' + encodeURIComponent(id);
}

export function searchHelpArticles(query: string): readonly HelpArticle[] {
  const words = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  if (!words.length) return HELP_ARTICLES;
  return HELP_ARTICLES.map((article) => {
    const title = article.title.toLowerCase();
    const content = [article.summary, article.terms, article.example, ...article.steps]
      .join(' ')
      .toLowerCase();
    const scores = words.map((word) => (title.includes(word) ? 3 : Number(content.includes(word))));
    return {
      article,
      score: scores.every(Boolean) ? scores.reduce((sum, score) => sum + score, 0) : 0,
    };
  })
    .filter(({ score }) => score > 0)
    .sort((first, second) => second.score - first.score)
    .map(({ article }) => article);
}

export function guidePath(id: GuideId): string {
  const [page, section] = GUIDE_TARGETS[id].route.split('#');
  return page + '?guide=' + id + (section ? '#' + section : '');
}
