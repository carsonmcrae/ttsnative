// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Find words in a document and jump to them.
 * Scope: A search box (results follow the typing after a short pause), how many sentences match,
 *   and each match with its section and the found words marked; choosing one jumps there.
 * Does NOT belong: Matching (the server) or player coordination (ReaderPage).
 */
import { Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { useId, useState } from 'react';
import { describeError } from '@/api/client';
import { useDocumentSearch } from '@/api/readingQueries';
import type { SectionOut } from '@/api/types';
import { Dialog } from '@/components/ui/Dialog';
import { Banner } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Field';
import { Listbox, ListboxOption } from '@/components/ui/Listbox';
import { cn } from '@/lib/cn';
import { useDebounced } from '@/lib/useDebounced';

const DEBOUNCE_MS = 250;

/** `text` with every case-insensitive occurrence of `query` wrapped in <mark> (plain text matching). */
export function markMatches(text: string, query: string): ReactNode[] {
  const wanted = query.trim().split(/\s+/).join(' ').toLowerCase();
  if (!wanted) return [text];
  const haystack = text.toLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  for (let at = haystack.indexOf(wanted); at !== -1; at = haystack.indexOf(wanted, from)) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <mark key={at} className="rounded-[2px] bg-highlight px-0.5 text-text">
        {text.slice(at, at + wanted.length)}
      </mark>,
    );
    from = at + wanted.length;
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}

interface SearchDialogProps {
  documentId: string;
  sections: readonly SectionOut[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onJump: (segmentIndex: number, sectionIndex: number) => void;
}

export function SearchDialog({
  documentId,
  sections,
  open,
  onOpenChange,
  onJump,
}: Readonly<SearchDialogProps>) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const resultsId = useId();
  const option = (index: number) => resultsId + '-' + index;
  const wanted = open ? text.trim() : '';
  const query = useDebounced(wanted, DEBOUNCE_MS);
  const current = wanted === query && wanted.length > 0;
  const results = useDocumentSearch(documentId, current ? query : '');
  const data = current ? results.data : undefined;
  const hits = data?.hits ?? [];
  const selected = Math.min(active, Math.max(0, hits.length - 1));
  const sectionTitle = (index: number) => sections.find((s) => s.index === index)?.title;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Search this document"
      size="lg"
      fixedBody
    >
      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle"
        />
        <Input
          role="combobox"
          aria-label="Search for"
          aria-autocomplete="list"
          aria-expanded={hits.length > 0}
          aria-controls={resultsId}
          aria-activedescendant={hits.length ? option(selected) : undefined}
          placeholder="A word, name or phrase"
          className="pl-9"
          maxLength={200}
          value={text}
          onChange={(event) => {
            setActive(0);
            setText(event.target.value);
          }}
          onKeyDown={(event) => {
            const hit = hits[selected];
            if (!hit) return;
            if (event.key === 'Enter') {
              event.preventDefault();
              onJump(hit.segmentIndex, hit.sectionIndex);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const direction = event.key === 'ArrowDown' ? 1 : -1;
              const next = (selected + direction + hits.length) % hits.length;
              setActive(next);
              document.getElementById(option(next))?.scrollIntoView?.({ block: 'nearest' });
            }
          }}
        />
      </div>
      <div aria-live="polite" className="mt-3 min-h-10 shrink-0 text-sm text-muted">
        {wanted && (!current || results.isFetching) ? 'Searching the document…' : null}
        {data && !results.isFetching ? summary(data.total, hits.length) : null}
      </div>
      {current && results.isError ? (
        <Banner tone="error">{describeError(results.error)}</Banner>
      ) : null}
      <Listbox
        id={resultsId}
        label="Matching sentences"
        className="min-h-0 flex-1 scrollbar-thin overflow-y-auto"
      >
        {data &&
          hits.map((hit, index) => (
            <ListboxOption
              key={hit.segmentIndex}
              id={option(index)}
              selected={index === selected}
              tabIndex={-1}
              className={cn(
                'w-full rounded-[var(--radius-md)] px-3 py-2 text-left text-sm leading-snug',
                index === selected ? 'bg-accent-soft' : 'hover:bg-surface-2',
              )}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onJump(hit.segmentIndex, hit.sectionIndex)}
            >
              <span className="block text-xs text-subtle">{sectionTitle(hit.sectionIndex)}</span>
              <span>{markMatches(hit.text, data.query)}</span>
            </ListboxOption>
          ))}
      </Listbox>
    </Dialog>
  );
}

function summary(total: number, shown: number): string {
  if (total === 0) return 'No sentences match.';
  const matches = `${total} matching sentence${total === 1 ? '' : 's'}`;
  return shown < total ? `${matches}, showing the first ${shown}` : matches;
}
