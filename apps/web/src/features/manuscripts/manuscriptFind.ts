// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Find and replace literal text in a manuscript’s editable Markdown.
 * Scope: Chapter offsets, per-chapter results and validation before replacement.
 * Does NOT belong: Tiptap editing, saving an updated draft or reading-copy search.
 */
import { CHAPTER_TEXT_LIMIT, type ManuscriptChapter } from './manuscriptData';

export interface ChapterSelection {
  start: number;
  end: number;
}

function findInChapter(chapter: ManuscriptChapter, query: string) {
  const first = chapter.text.indexOf(query);
  if (first === -1) return null;
  let count = 1;
  for (
    let next = chapter.text.indexOf(query, first + query.length);
    next !== -1;
    next = chapter.text.indexOf(query, next + query.length)
  ) {
    count++;
  }
  const end = first + query.length;
  // Textareas normalize line endings when assigning a string to their value.
  const editorStart = chapter.text.slice(0, first).replaceAll('\r\n', '\n').length;
  return {
    chapter,
    selection: { start: editorStart, end: editorStart + query.replaceAll('\r\n', '\n').length },
    count,
    excerpt: chapter.text.slice(Math.max(0, first - 40), Math.min(chapter.text.length, end + 70)),
  };
}

export function findInManuscript(chapters: readonly ManuscriptChapter[], query: string) {
  if (!query) return [];
  return chapters.flatMap((chapter) => {
    const match = findInChapter(chapter, query);
    return match ? [match] : [];
  });
}

export function replaceManuscriptText(
  chapters: readonly ManuscriptChapter[],
  matches: ReturnType<typeof findInManuscript>,
  query: string,
  replacement: string,
) {
  const difference = replacement.length - query.length;
  const tooLong = matches.find(
    ({ chapter, count }) => chapter.text.length + difference * count > CHAPTER_TEXT_LIMIT,
  );
  if (tooLong) return { tooLong: tooLong.chapter.title };
  const affected = new Set(matches.map(({ chapter }) => chapter.id));
  return {
    chapters: chapters.map((chapter) =>
      affected.has(chapter.id)
        ? { ...chapter, text: chapter.text.replaceAll(query, () => replacement) }
        : chapter,
    ),
  };
}
