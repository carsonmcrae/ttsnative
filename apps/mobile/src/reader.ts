// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep reading positions stable between native phone editions.
 * Scope: Bounded text import, segmentation, chapter offsets and portable library records.
 * Does NOT belong: Networking or permission to charge a customer.
 */

export const maxText = 500_000;
export type Book = { id: string; title: string; text: string; cursor: number; marks: number[] };
export type Passage = { offset: number; words: string; heading: boolean };
function segmentEnd(rest: string) {
  if (rest.length <= 650) return rest.length;
  const space = rest.lastIndexOf(' ', 650);
  if (space > 350) return space;
  return /[\uD800-\uDBFF]/u.test(rest.charAt(649)) ? 649 : 650;
}
export function passages(text: string): Passage[] {
  const rows: Passage[] = [];
  for (const line of text.matchAll(/[^\r\n]+/gu)) {
    let heading = /^#{1,6}\s/u.test(line[0]);
    const pattern = /[^.!?…。！？]+[.!?…。！？]*|[.!?…。！？]+/gu;
    for (const part of line[0].matchAll(pattern)) {
      let rest = part[0];
      let pos = line.index + part.index;
      while (rest.length > 0) {
        const end = segmentEnd(rest);
        const value = rest.slice(0, end);
        if (value.trim()) {
          rows.push({
            offset: pos + value.length - value.trimStart().length,
            words: value.trim(),
            heading,
          });
          // A heading with punctuation or several speech chunks is still one chapter.
          heading = false;
        }
        rest = rest.slice(end);
        pos += end;
      }
    }
  }
  return rows;
}
export function locate(rows: Passage[], offset: number) {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (rows[mid]!.offset <= offset) low = mid + 1;
    else high = mid;
  }
  return Math.max(0, low - 1);
}
// The native extractors return UTF-16 offsets and -1 for pages without text. Keep that
// information separate from the saved plain-text reader format.
export function pdfPages(text: string, offsets: number[]) {
  if (!Array.isArray(offsets) || offsets.length > 500) throw Error('Invalid PDF page count');
  let previous = -1;
  let skipped = 0;
  for (const offset of offsets) {
    if (offset === -1) {
      skipped++;
      continue;
    }
    if (
      !Number.isInteger(offset) ||
      offset <= previous ||
      offset >= text.length ||
      (previous === -1 ? offset !== 0 : text.slice(offset - 2, offset) !== '\n\n')
    )
      throw Error('Invalid PDF page position');
    previous = offset;
  }
  if (previous === -1) throw Error('Empty PDF');
  return { offsets, skipped };
}
export function currentPage(pdf: ReturnType<typeof pdfPages> | undefined, cursor: number) {
  if (!pdf) return;
  const { offsets, skipped } = pdf;
  for (let i = offsets.length - 1; i >= 0; i--) {
    const offset = offsets[i]!;
    if (offset >= 0 && offset <= cursor) return { page: i + 1, total: offsets.length, skipped };
  }
}
export function newBook(text: string, title: string): Book {
  if (!text.trim() || text.length > maxText || text.includes('\0'))
    throw Error('Use a text or Markdown file up to 500,000 characters.');
  return {
    id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join(''),
    title: (title.trim() || text.trim().split('\n', 1)[0]!).slice(0, 100),
    text,
    cursor: 0,
    marks: [],
  };
}
export function copyFromFile(raw: string): Book {
  const data = JSON.parse(raw);
  if (
    data?.format !== 'ttsnative-reader/1' ||
    typeof data.text !== 'string' ||
    typeof data.title !== 'string'
  )
    throw Error('Unknown reader copy');
  const book = newBook(data.text, data.title);
  const valid = (n: unknown) =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n < book.text.length;
  if (
    !valid(data.cursor) ||
    !Array.isArray(data.marks) ||
    data.marks.length > 10000 ||
    !data.marks.every(valid)
  )
    throw Error('Invalid reading positions');
  return { ...book, cursor: data.cursor, marks: [...new Set<number>(data.marks)] };
}
export function portable(book: Book) {
  const { title, text, cursor, marks } = book;
  return JSON.stringify({ format: 'ttsnative-reader/1', title, text, cursor, marks });
}
export function boundedRate(rate: number) {
  return Number.isFinite(rate) ? Math.max(0.5, Math.min(2, rate)) : 1;
}
