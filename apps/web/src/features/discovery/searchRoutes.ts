// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Map local search matches to concrete TTSNative destinations.
 * Scope: Result categories, feature aliases and item-specific routes.
 * Does NOT belong: Loading results or presenting the search dialog.
 */
export type SearchKind =
  | 'document'
  | 'content'
  | 'work'
  | 'voice'
  | 'character'
  | 'cast'
  | 'bookmark'
  | 'comment'
  | 'media'
  | 'tag'
  | 'pronunciation';

export interface SearchHit {
  kind: SearchKind;
  id: string;
  title: string;
  subtitle: string | null;
  documentId: string | null;
  segmentIdx: number | null;
}

export interface SearchResult {
  id: string;
  title: string;
  subtitle?: string | null;
  group: SearchGroup;
  to: string;
}

const groups = {
  document: 'Books and documents',
  content: 'Inside documents',
  work: 'Included books',
  voice: 'Voices',
  character: 'Characters',
  cast: 'Saved casts',
  bookmark: 'Bookmarks and notes',
  comment: 'Document comments',
  media: 'Imported audio',
  tag: 'Library tags',
  pronunciation: 'Pronunciations',
} as const satisfies Record<SearchKind, string>;

type SearchGroup = (typeof groups)[SearchKind] | 'Dialogue tags' | 'Settings' | 'Actions' | 'Help';

function withQuery(path: string, key: string, value: string): string {
  return path + '?' + new URLSearchParams({ [key]: value }).toString();
}

export function searchDestination(hit: SearchHit): SearchResult {
  const reader = '/read/' + encodeURIComponent(hit.documentId ?? hit.id);
  const destinations: Record<SearchKind, string> = {
    document: reader,
    content: withQuery(reader, 'sentence', String(hit.segmentIdx ?? 0)),
    work: withQuery('/explore', 'work', hit.id),
    voice: withQuery('/voices', 'voice', hit.id),
    character: withQuery(reader, 'character', hit.title),
    cast: withQuery('/library', 'cast', hit.id),
    bookmark: withQuery(reader, 'sentence', String(hit.segmentIdx ?? 0)),
    comment: withQuery(reader, 'comment', hit.id),
    media: withQuery('/settings', 'media', hit.id) + '#music-effects',
    tag: hit.documentId
      ? withQuery('/library', 'tag', hit.title)
      : withQuery('/settings', 'tag', hit.title) + '#dialogue',
    pronunciation: withQuery('/settings', 'rule', hit.id) + '#pronunciation',
  };
  return {
    id: hit.kind + '-' + hit.id,
    title: hit.title,
    subtitle: hit.subtitle,
    group: hit.kind === 'tag' && !hit.documentId ? 'Dialogue tags' : groups[hit.kind],
    to: destinations[hit.kind],
  };
}

const routes = [
  ['Simple TTS', '/simple-tts', 'quick reading read aloud text to speech'],
  ['Paste text', '/library?add=paste', 'import document file clipboard'],
  ['Import a web page', '/library?add=web', 'website url link html'],
  ['Review a scanned PDF', '/library?add=pdf', 'ocr image recognition scan import pdf'],
  ['Voice Studio', '/studio', 'voice cloning record custom clone'],
  ['Exports', '/exports', 'export audiobook mp3 m4b queue download jobs'],
  ['Appearance', '/settings#appearance', 'settings theme dark light zoom typeface contrast'],
  [
    'Playback',
    '/settings#playback',
    'settings narration speed pace repeat highlight timing pause interface sounds button clicks cues',
  ],
  [
    'Dialogue recognition',
    '/settings#dialogue',
    'settings dialogue tags verb attribution character casting',
  ],
  [
    'Pronunciation',
    '/settings#pronunciation',
    'settings phonetic sounds like dictionary mispronounces',
  ],
  ['Included books', '/settings#included-books', 'settings public domain epub sample download'],
  [
    'Music & sound effects',
    '/settings#music-effects',
    'settings background audio soundtrack import wav',
  ],
  ['Backup & recovery', '/settings#backup-recovery', 'settings backups restore checkpoint zip'],
  ['Storage', '/settings#storage', 'settings disk cache space'],
  ['Phones & tablets', '/settings#lan', 'settings mobile lan local network pairing qr'],
  ['Speech API', '/settings#speech-api', 'settings automation ai agent mcp cli http integration'],
  ['Audiobookshelf', '/settings#audiobookshelf', 'settings audio server share'],
  ['Engines & models', '/settings#engines', 'settings download install kokoro piper chatterbox'],
  ['Privacy', '/settings#privacy', 'settings data network offline'],
  ['About', '/settings#about', 'settings version diagnostics update release history'],
  ['Help & Tutorials', '/help', 'onboarding walkthrough tutorial guide help'],
] as const;

export function featureMatches(query: string): SearchResult[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/);
  return routes.flatMap(([title, path, aliases]) => {
    const search = (title + ' ' + aliases).toLocaleLowerCase();
    return words.every((word) => search.includes(word))
      ? [
          {
            id: path,
            title,
            group: path.startsWith('/settings') ? 'Settings' : 'Actions',
            to: path,
          },
        ]
      : [];
  });
}
