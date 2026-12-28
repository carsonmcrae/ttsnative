// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Let Pro readers reach every chapter, bookmark or matching passage.
 * Scope: Bounded result pages and chapter jumps shared by both phone clients.
 * Does NOT belong: Entitlement verification, playback control or saving to the library.
 */

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { adjacentChapters, bookmarks, excerpt, positions } from './navigation';
import type { Passage } from './reader';

type Props = {
  rows: Passage[];
  marks: number[] | undefined;
  current: number;
  jump: (target: number, continueReading: boolean) => void;
};
const pageSize = 20;

function Results({
  rows,
  hits,
  needle,
  current,
  jump,
  title,
}: Omit<Props, 'marks'> & { hits: number[]; needle: string; title: string }) {
  const [wanted, setPage] = useState(1);
  const pages = Math.ceil(hits.length / pageSize);
  const page = Math.min(wanted, pages);
  const start = (page - 1) * pageSize;
  if (!hits.length)
    return (
      <p role="status">
        {needle ? 'No matching passages.' : 'No ' + title.toLowerCase() + ' yet.'}
      </p>
    );
  const visible = hits.slice(start, start + pageSize);
  return (
    <>
      <p role="status">
        {title} {start + 1}–{start + visible.length} of {hits.length}
      </p>
      {pages > 1 && (
        <div className="pager">
          <button
            aria-label="Previous page"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const n = Number(new FormData(event.currentTarget).get('page'));
              if (Number.isInteger(n) && n >= 1 && n <= pages) setPage(n);
            }}
          >
            <input
              key={page}
              aria-label="Results page"
              name="page"
              type="number"
              inputMode="numeric"
              min={1}
              max={pages}
              required
              defaultValue={page}
            />
            <span>of {pages}</span>
            <button aria-label="Go to page">Go</button>
          </form>
          <button
            aria-label="Next page"
            disabled={page === pages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      )}
      <ol aria-label={title} start={start + 1}>
        {visible.map((index) => (
          <li key={index}>
            <button
              aria-current={index === current ? 'location' : undefined}
              onClick={() => jump(index, false)}
            >
              <small>Passage {index + 1}</small>
              {excerpt(rows[index]!.words, needle)}
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

export function BookNavigation({ rows, marks, current, jump }: Props) {
  const chapters = useMemo(() => positions(rows, (p) => p.heading), [rows]);
  const saved = useMemo(() => bookmarks(rows, marks), [rows, marks]);
  const { previous, next } = adjacentChapters(chapters, current);
  const [kind, setKind] = useState(chapters.length ? 'Chapters' : 'Bookmarks');
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const matches = useMemo(
    () => (needle ? positions(rows, (p) => p.words.toLowerCase().includes(needle)) : []),
    [rows, needle],
  );
  const title = needle ? 'Matches' : kind;
  const hits = needle ? matches : kind === 'Chapters' ? chapters : saved;
  return (
    <section className="browse" aria-label="Browse book">
      <h2>Browse book</h2>
      {!!chapters.length && (
        <div className="browse-pair">
          <button
            disabled={previous === undefined}
            onClick={() => previous !== undefined && jump(previous, true)}
          >
            Previous chapter
          </button>
          <button
            disabled={next === undefined}
            onClick={() => next !== undefined && jump(next, true)}
          >
            Next chapter
          </button>
        </div>
      )}
      <label>
        Find in book
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="browse-pair">
        {['Chapters', 'Bookmarks'].map((label) => (
          <button
            key={label}
            aria-pressed={title === label}
            onClick={() => {
              setKind(label);
              setQuery('');
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <Results key={needle || title} {...{ rows, current, jump, hits, title, needle }} />
    </section>
  );
}
