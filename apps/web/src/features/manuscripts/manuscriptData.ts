// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Use the writing desk’s saved revision for validation and downstream actions.
 * Scope: Manuscript API types, update comparison, clipboard recovery text, and browser downloads.
 * Does NOT belong: Editor layout or file-system writes on the server.
 */
import type { components } from '@/api/schema.gen';

export type Manuscript = components['schemas']['Manuscript'];
export type ManuscriptSummary = components['schemas']['ManuscriptSummary'];
export type ManuscriptWrite = components['schemas']['ManuscriptWrite'];
export type ManuscriptChapter = components['schemas']['ManuscriptChapter'];
export type ManuscriptFormat = 'docx' | 'md';

export const TITLE_LIMIT = 180;
export const CHAPTER_LIMIT = 120;
export const CHAPTER_TEXT_LIMIT = 200_000;

export const manuscriptKeys = ['manuscripts'] as const;
export const manuscriptKey = (id: string) => [...manuscriptKeys, id] as const;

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
