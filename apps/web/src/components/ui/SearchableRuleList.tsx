// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep a settings vocabulary usable as it grows.
 * Scope: Local search, page controls, and accessible list structure for saved rules.
 * Does NOT belong: The format, validation, or mutations for individual rules.
 */
import type { ReactNode } from 'react';
import { useId, useState } from 'react';
import { Button } from './Button';
import { Input } from './Field';

const PAGE_SIZE = 8;

interface SearchableRuleListProps<T> {
  title: string;
  searchLabel: string;
  initialSearch?: string;
  items: readonly T[];
  searchText: (item: T) => string;
  renderRow: (item: T) => ReactNode;
  empty: string;
}

export function SearchableRuleList<T>({
  title,
  searchLabel,
  initialSearch = '',
  items,
  searchText,
  renderRow,
  empty,
}: Readonly<SearchableRuleListProps<T>>) {
  const id = useId();
  const [search, setSearch] = useState(initialSearch);
  const [page, setPage] = useState(0);
  const query = search.trim().toLowerCase();
  const matches = items.filter((item) => searchText(item).toLowerCase().includes(query));
  const last = Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1);
  const current = Math.min(page, last);
  const start = current * PAGE_SIZE;

  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-line pt-4">
      <h3 id={id} className="text-sm font-semibold">
        {title}
      </h3>
      {items.length > 0 ? (
        <Input
          type="search"
          aria-label={searchLabel}
          placeholder={searchLabel}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(0);
          }}
        />
      ) : null}
      {matches.length > 0 ? (
        <ul aria-labelledby={id} className="flex flex-col">
          {matches.slice(start, start + PAGE_SIZE).map(renderRow)}
        </ul>
      ) : (
        <p className="text-[13px] text-muted">{items.length ? 'No matches.' : empty}</p>
      )}
      {last > 0 ? (
        <nav aria-label={title + ' pages'} className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => setPage(current - 1)} disabled={current === 0}>
            Previous page
          </Button>
          <Button size="sm" onClick={() => setPage(current + 1)} disabled={current === last}>
            Next page
          </Button>
          <output className="text-xs text-muted">
            Page {current + 1} of {last + 1}
          </output>
        </nav>
      ) : null}
    </section>
  );
}
