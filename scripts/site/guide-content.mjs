// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Explain TTSNative’s most useful reading and audiobook workflows.
 * Scope: Published-version guide copy, in-app Help IDs, related guides and documentation.
 * Does NOT belong: Page templates, metadata generation or deployments.
 */

/**
 * @typedef {{ label:string, href:string }} GuideLink
 */

/**
 * @typedef {{slug:string, title:string, description:string, audience:string, steps:string[],
 *   detail: {heading:string, text:string, source?:GuideLink}[], related:string[], links:GuideLink[],
 *   help?:string[], later?:string, image?: {file:string,alt:string,caption:string}}} PublicGuide
 */

/** @type {PublicGuide[]} */
export const guides = [
  {
    slug: 'offline-text-to-speech',
    title: 'Private, offline text-to-speech for Windows',
    description:
      'Read PDFs, EPUBs, Word documents and personal notes aloud using an open-source desktop app that generates speech on your computer.',
    audience:
      'Use this workflow when you want to hear confidential notes, long articles or a personal reading library without sending the material to a hosted voice service.',
    steps: [
      'Install TTSNative for Windows 11 (64-bit). When running from source, complete the initial setup and get the local voice model before you plan to work offline.',
      'Open Library. Upload a supported file or choose Paste text to add a passage. Open the document, pick an installed voice and press Play.',
      'Watch the sentence highlight as speech advances. Adjust the playback speed or use Contents to jump to a chapter. Your reading position is stored on the same computer.',
    ],
    detail: [
      {
        heading: 'What runs on your computer',
        text: 'With the models installed, file extraction, speech generation and MP3 and WAV export run locally. Your library, recordings and cached audio live on the host. Internet access is needed for new downloads and web imports, and for transfers to an Audiobookshelf server outside your local network.',
      },
      {
        heading: 'Choose the installation that fits your device',
        text: 'The desktop installer and Microsoft Store distribution are for Windows 11 (64-bit). The source project can be run with Node.js and Git on Windows, macOS or Linux. The released platform notes describe the test coverage for each.',
      },
      {
        heading: 'Compare offline reading by device',
        text: 'Speechify publishes an option that generates speech directly on iOS. TTSNative’s Windows app generates new speech offline once the model is installed. Compare the device where you want to read and generate audio.',
        source: {
          label: 'Speechify’s on-device iOS announcement',
          href: 'https://speechify.com/news/speechify-launches-on-device-ios-ai-voices-for-offline-reading/',
        },
      },
      {
        heading: 'Consider whether you need offline generation or saved audio',
        text: 'NaturalReader’s Personal guide describes downloadable MP3 conversion for subscribers. TTSNative can read a newly imported local document and export an MP3 on the same computer without a subscription.',
        source: {
          label: 'NaturalReader’s Personal audio guide',
          href: 'https://help.naturalreaders.com/en/articles/11543218-working-with-text-and-audio-personal-version',
        },
      },
    ],
    related: ['convert-epub-pdf-to-audiobook', 'pdf-accessibility', 'local-tts-automation'],
    links: [
      {
        label: 'Source installation and platform requirements',
        href: 'docs/wiki/Installation.md',
      },
      {
        label: 'What connections TTSNative makes',
        href: 'docs/wiki/Privacy-and-Security.md',
      },
    ],
    image: {
      file: 'reader-light.png',
      alt: 'TTSNative reader highlighting a sentence and showing playback controls below the document',
      caption: 'The reader highlights the current sentence during local narration.',
    },
  },
  {
    slug: 'convert-epub-pdf-to-audiobook',
    title: 'Convert an EPUB, PDF or manuscript into an audiobook',
    description:
      'Turn a text document into MP3, WAV, a chaptered M4B audiobook or a read-along EPUB using installed voices.',
    audience:
      'Use this for personal listening or author review. Start with an ebook or manuscript you can lawfully use, with readable text and a sensible chapter structure.',
    steps: [
      'Add a DRM-free EPUB, text PDF, DOCX or Markdown file from Library. For a manuscript, use heading styles and check that its chapters appear in Contents.',
      'Open the document and listen to a short section. Choose your voice, speaking pace and any pronunciation fixes before exporting the entire book.',
      'Choose Export audio in the reader. Pick the current section, a range or the whole document. Add audiobook details and a cover when needed. Start the export and open Exports to follow progress.',
    ],
    detail: [
      {
        heading: 'Which file to choose',
        text: 'Choose MP3 for a small, widely playable file or WAV for lossless audio. Use M4B to keep chapters in a supported audiobook player. M4B requires FFmpeg installed locally. A read-along EPUB 3 embeds narration and works with readers that support EPUB Media Overlays.',
      },
      {
        heading: 'Prepare a short preview first',
        text: 'A short export lets you check character voices, pronunciation and the chapter order in your player. Large exports take time and disk space. Pause and resume an export from its job card if you need to stop.',
      },
      {
        heading: 'Compare with an online production workspace',
        text: 'ElevenLabs documents manuscript upload, automated character casting and publishing to partner platforms in its Audiobooks product. Consider that workflow if you want its online workspace and distribution options. Use TTSNative when you want an offline review and export workflow using your installed voices.',
        source: {
          label: 'ElevenLabs Audiobooks documentation',
          href: 'https://elevenlabs.io/docs/eleven-creative/products/audiobooks',
        },
      },
    ],
    related: ['character-voices', 'pronunciation', 'pdf-accessibility'],
    links: [
      {
        label: 'Full export instructions and format options',
        href: 'docs/wiki/Exporting-Audio.md',
      },
    ],
    later:
      'Batch export can queue multiple selected books from Library. Each document can keep its saved reading voice and chapter range or use an override in the batch.',
  },
  {
    slug: 'character-voices',
    title: 'Assign character voices in a manuscript',
    description:
      'Give fictional characters distinct voices, keep a narrator for prose and check dialogue before exporting an audiobook.',
    audience:
      'For authors and editors listening for pacing, voice consistency or unclear attribution. Try a scene with both dialogue and action beats before preparing the full manuscript.',
    steps: [
      'Import a short DOCX or Markdown scene. Use curly or straight double quotation marks consistently around speech, and put speaker names in explicit tags where your manuscript already uses them.',
      'Open Voices & effects. Pick a general dialogue voice if you need one. Assign distinct voices to detected characters. Enable the option to keep narrator speech separate from quoted dialogue when appropriate.',
      'Listen to exchanges near chapter breaks and lines with an ambiguous speaker. For a difficult passage, select the sentence in the reader and use Voice & effect for a manual override. Listen to the result before exporting.',
    ],
    detail: [
      {
        heading: 'Try a short exchange',
        text: 'Use two lines such as “That is my key,” Mara says. “It was on the stairs,” Jules replies. Assign voices to both names. If an attribution is missed, listen to the sentence with your fallback voice or assign a voice manually.',
      },
      {
        heading: 'Keep the author’s wording',
        text: 'Issue #116 describes present-tense fiction that uses expressive tags and action beats. Recognition in version 2.3.0 covers only some tag forms. An action such as a character crossing the room may offer a clue. The right voice can depend on context. Check the rendered scene before relying on it for delivery.',
      },
    ],
    related: ['convert-epub-pdf-to-audiobook', 'pronunciation', 'voice-studio'],
    links: [
      {
        label: 'Reader controls in 2.3.0',
        href: 'docs/wiki/Reading-Documents.md',
      },
      {
        label: 'Read the author’s request in issue #116',
        href: 'https://github.com/carsonmcrae/ttsnative/issues/116',
      },
    ],
    help: ['dialogue-tags', 'character-casting'],
  },
  {
    slug: 'voice-studio',
    title: 'Choose a reading voice or create a voice in Voice Studio',
    description:
      'Compare installed voices on the same passage and learn when to use a matched or consented cloned voice.',
    audience:
      'For readers looking for a comfortable narrator and creators who have a recording they are permitted to use.',
    steps: [
      'In Voices, filter by language or accent. Paste a short comparison passage so each preview speaks the same names, sentences and punctuation.',
      'Choose Use for reading to set a default voice, or choose a voice from the reader for a particular document. Check a longer section before using a voice in a full-length export.',
      'On the host computer, open Voice Studio and create a voice from a clear recording. Record yourself or get explicit permission from the speaker before importing their audio.',
    ],
    detail: [
      {
        heading: 'Matched voices and optional cloning',
        text: 'Version 2.3.0 can make a matched voice by blending built-in voices near the recording’s pitch. It sounds like a blend of those voices. For a closer rendition, the separate Chatterbox cloning engine requires its own download and supported hardware. Engine installation can be blocked by Windows S mode.',
      },
      {
        heading: 'Preview with a representative sample',
        text: 'A quiet recording with clear speech helps. Use the Studio’s recording checks, then preview a different passage from the recording. Keep consent for recordings and their intended use. Application and model licences have separate terms.',
      },
    ],
    related: ['offline-text-to-speech', 'pronunciation', 'character-voices'],
    links: [
      {
        label: 'Voice Studio recording guidance',
        href: 'docs/wiki/Voice-Studio.md',
      },
      {
        label: 'Listen to samples generated by TTSNative',
        href: '%BASE_URL%/#voices',
      },
      {
        label: 'Voice catalogue and model licences',
        href: 'docs/wiki/Voices.md',
      },
    ],
    image: {
      file: 'voices.png',
      alt: 'Voice catalogue with language filters, previews and a comparison passage field',
      caption: 'Use one passage for several voice previews so you can compare how each speaks it.',
    },
  },
  {
    slug: 'pronunciation',
    title: 'Fix a voice’s pronunciation of a word or name',
    description:
      'Teach TTSNative a sounds-like spelling and preview it before committing to a long document export.',
    audience:
      'For names, regional words and invented terms that an otherwise suitable reading voice says incorrectly.',
    steps: [
      'Select a word or short phrase in the reader and choose Fix pronunciation. You can also add a rule in Settings → Pronunciation.',
      'Keep the original under Word or name and write a phonetic spelling under Say it as. For example, try NYOH-kee for gnocchi and preview both versions in your reading voice.',
      'Save a common correction for all documents or use a document-specific rule for a character name. Use exact case when capitalization should change what is spoken.',
    ],
    detail: [
      {
        heading: 'Listen before exporting',
        text: 'The rule changes the spoken text while preserving your manuscript spelling. A document rule takes precedence there. Try your correction in a complete sentence, since voices vary in pacing and stress. The project’s pronunciation tests describe when changed text is regenerated.',
      },
      {
        heading: 'When a spelling needs refinement',
        text: 'Try shorter sounds and syllable breaks first. Adjust the spelling for your selected voice. Ordinary phonetic spelling is enough to try a correction. Export a short range and listen again before exporting the whole book.',
      },
    ],
    related: ['voice-studio', 'character-voices', 'convert-epub-pdf-to-audiobook'],
    links: [
      {
        label: 'Fixing words from inside the reader',
        href: 'docs/wiki/Reading-Documents.md#fixing-a-words-pronunciation',
      },
    ],
    help: ['pronunciations'],
  },
  {
    slug: 'pdf-accessibility',
    title: 'Listen to PDFs with highlighting and handle scanned pages',
    description:
      'Learn how to check a PDF’s text layer, prepare image-only pages and follow narration with a readable layout.',
    audience:
      'For students, proofreaders and anyone who benefits from hearing a document while following its text.',
    steps: [
      'Try selecting a sentence in your current PDF viewer. If the page has selectable text, add it to Library. Read the import warnings and check a page with columns, footnotes or unusual layout.',
      'Open the document in the reader. Press Play and follow the highlighted sentence. Use speed controls or select a sentence to start from there.',
      'Try larger reading text or more contrast under Settings → Appearance. Listen to one page first to check whether the extracted paragraphs follow the original reading order.',
    ],
    detail: [
      {
        heading: 'Image-only scans',
        text: 'A scanned PDF can contain a picture of each page with no text layer. In version 2.3.0, use an OCR tool to create a searchable PDF or export its text before importing it. Check names, numbers, headers, columns and incomplete words after recognition.',
      },
      {
        heading: 'When to choose another source',
        text: 'If good text is available in DOCX or EPUB, heading styles usually produce clearer chapter navigation than a fixed-layout PDF. Keep the original document for diagrams and tables that need visual context.',
      },
    ],
    related: ['offline-text-to-speech', 'convert-epub-pdf-to-audiobook', 'pronunciation'],
    links: [
      {
        label: 'PDF and reader documentation for 2.3.0',
        href: 'docs/wiki/Reading-Documents.md#scanned-pdfs',
      },
    ],
    help: ['scanned-pdfs', 'appearance-and-highlighting'],
  },
  {
    slug: 'local-tts-automation',
    title: 'Generate speech and automate reading on your computer',
    description:
      'Use TTSNative’s optional local speech API or a local assistant to open a document, read it aloud or save narration.',
    audience:
      'For developers connecting a local program to speech generation, or anyone who wants a supported assistant to read files using voices already installed on the same computer.',
    steps: [
      'Keep TTSNative running on your computer with an installed voice. For a local program that sends short text, enable the Speech API in Settings and create a token.',
      'Configure your program using the local address shown in Settings. Send the token in the authorization header. The OpenAI-compatible speech endpoint returns audio made by your local engine.',
      'For document reading, use the matching TTSNative reader integration. Check that the installed app supports agent protocol 1 before asking to import, read or export a local file.',
    ],
    detail: [
      {
        heading: 'Choose the appropriate interface',
        text: 'The text-to-speech HTTP API handles short synthesis requests, up to 4,000 characters per request in 2.3.0. The packaged reader skill works with supported local assistants and submits document actions to TTSNative. An assistant can have its own privacy policies and network access.',
      },
      {
        heading: 'Keep access intentional',
        text: 'Use the displayed loopback address for local automation and share tokens only with programs you trust. Revoke or replace the token when access changes. Desktop playback requires an interactive session. Browsers can require a Play click.',
      },
    ],
    related: ['offline-text-to-speech', 'convert-epub-pdf-to-audiobook', 'voice-studio'],
    links: [
      {
        label: 'Local speech API setup and supported formats',
        href: 'docs/guides/local-speech-api.md',
      },
      {
        label: 'Set up the 2.3.0 reader skill',
        href: 'docs/guides/agent-skill.md',
      },
    ],
    later:
      'The Model Context Protocol (MCP) server and CLI expose scoped local application actions in addition to the reader skill. Use the released automation setup for your agent, with confirmation for operations that require it.',
  },
];
