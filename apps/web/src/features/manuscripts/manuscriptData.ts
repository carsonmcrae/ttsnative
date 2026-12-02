// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Use the writing desk’s saved revision for validation and downstream actions.
 * Scope: Manuscript API types, update comparison, clipboard recovery text, and browser downloads.
 * Does NOT belong: Editor layout or file-system writes on the server.
 */
import type { components, paths } from '@/api/schema.gen';

export type Manuscript = components['schemas']['Manuscript'];
export type ManuscriptSummary = components['schemas']['ManuscriptSummary'];
export type ManuscriptWrite = components['schemas']['ManuscriptWrite'];
export type ManuscriptChapter = components['schemas']['ManuscriptChapter'];
export type ManuscriptExport = Required<
  NonNullable<paths['/api/manuscripts/{manuscript_id}/export']['get']['parameters']['query']>
>;
export type ManuscriptFormat = ManuscriptExport['format'];
export type ManuscriptRevision = components['schemas']['ManuscriptRevision'];

export const TITLE_LIMIT = 180;
export const CHAPTER_LIMIT = 120;
export const CHAPTER_TEXT_LIMIT = 200_000;

export const manuscriptKeys = ['manuscripts'] as const;
export const manuscriptKey = (id: string) => [...manuscriptKeys, id] as const;
export const manuscriptRevisions = (id: string) => [...manuscriptKey(id), 'revisions'] as const;

export function validManuscript(draft: ManuscriptWrite) {
  return Boolean(draft.title.trim()) && draft.chapters.every(({ title }) => title.trim());
}

const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function manuscriptDate(value: string | number) {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? 'Date unavailable' : timestamp.format(time);
}

export function draftOf({ title, author, revision, chapters }: Manuscript): ManuscriptWrite {
  return { title, author, revision, chapters };
}

export function hasChanges(saved: ManuscriptWrite, draft: ManuscriptWrite): boolean {
  if (saved.title !== draft.title || saved.author !== draft.author) return true;
  if (saved.chapters.length !== draft.chapters.length) return true;
  return saved.chapters.some(({ id, title, text }, index) => {
    const edited = draft.chapters[index]!;
    return id !== edited.id || title !== edited.title || text !== edited.text;
  });
}

export function draftAsText(draft: ManuscriptWrite): string {
  return [
    '# ' + draft.title,
    draft.author,
    ...draft.chapters.map(({ title, text }) => '## ' + title + '\n\n' + text),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function downloadManuscript(blob: Blob, title: string, format: ManuscriptFormat) {
  const clean = title.replace(/[^\p{L}\p{N}\- ]+/gu, '').trim();
  const name = Array.from(clean).slice(0, 100).join('') || 'Manuscript';
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name + '.' + format;
  link.click();
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
