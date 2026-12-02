// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Narrow a manuscript’s dialogue review by text, attribution, and section.
 * Scope: Search, the two filters for the document-wide review, and navigating its pages.
 * Does NOT belong: Exact-sentence review, fetching results, or making corrections.
 */
import { useState } from 'react';
import type { SectionOut } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { SearchFilters } from '@/components/ui/SearchFilters';

export interface CastFilters {
  q: string;
  unassigned: boolean;
  section: number | undefined;
}

export function CastReviewFilters({
  sections,
  filters,
  onChange,
}: Readonly<{
  sections: readonly Pick<SectionOut, 'index' | 'title'>[];
  filters: CastFilters;
  onChange: (filters: CastFilters) => void;
}>) {
  const [draft, setDraft] = useState(filters.q);
  const { section, unassigned } = filters;
  return (
    <SearchFilters
      label="Filters"
      activeCount={Number(unassigned) + Number(section !== undefined)}
      search={
        <form
          role="search"
          aria-label="Search dialogue"
          className="flex min-w-0 items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            onChange({ ...filters, q: draft.trim() });
          }}
        >
          <Field label="Dialogue text or speaker" className="min-w-0 flex-1">
            {({ id }) => (
              <Input
                id={id}
                type="search"
                maxLength={160}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                className="max-sm:h-11"
              />
            )}
          </Field>
          <Button type="submit" className="px-2 max-sm:h-11 sm:px-3">
            Search
          </Button>
        </form>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Show lines">
          {({ id }) => (
            <Select
              id={id}
              value={unassigned ? 'unassigned' : 'all'}
              onChange={(event) =>
                onChange({ ...filters, unassigned: event.target.value === 'unassigned' })
              }
            >
              <option value="all">All dialogue</option>
              <option value="unassigned">Unassigned dialogue</option>
            </Select>
          )}
        </Field>
        <Field label="Chapter or section">
          {({ id }) => (
            <Select
              id={id}
              value={section ?? 'all'}
              onChange={(event) => {
                const value = event.target.value;
                onChange({ ...filters, section: value === 'all' ? undefined : Number(value) });
              }}
            >
              <option value="all">All sections</option>
              {sections.map(({ index, title }) => (
                <option key={index} value={index}>
                  {title}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </SearchFilters>
  );
}

export function ReviewPagination({
  offset,
  onOffset,
  pageSize,
  total,
  busy,
}: Readonly<{
  offset: number;
  onOffset: (offset: number) => void;
  pageSize: number;
  total: number;
  busy: boolean;
}>) {
  if (offset === 0 && pageSize >= total) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        onClick={() => onOffset(Math.max(0, offset - pageSize))}
        disabled={offset === 0 || busy}
      >
        Previous page
      </Button>
      <Button
        size="sm"
        onClick={() => onOffset(offset + pageSize)}
        disabled={offset + pageSize >= total || busy}
      >
        Next page
      </Button>
    </div>
  );
}
