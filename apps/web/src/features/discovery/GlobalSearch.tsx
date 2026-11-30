// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Search TTSNative from anywhere with a keyboard or touch.
 * Scope: Debounced local catalog requests, offline help and feature suggestions, and result navigation.
 * Does NOT belong: Building the server search index or editing any search result.
 */
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { closeOnly, Dialog } from '@/components/ui/Dialog';
import { StatusRegion } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Field';
import { helpArticlePath, searchHelpArticles } from '@/features/help/articles';
import { cn } from '@/lib/cn';
import { featureMatches, searchDestination } from './searchRoutes';
import type { SearchHit, SearchResult } from './searchRoutes';

const RESULTS = 'global-search-results';
const optionId = (index: number) => 'global-search-result-' + index;

export function SearchTrigger({
  compact = false,
  onOpen,
}: Readonly<{ compact?: boolean; onOpen: () => void }>) {
  return (
    <Button
      aria-label="Search TTSNative"
      icon={<Search size={16} />}
      onClick={onOpen}
      size="sm"
      className={cn('w-full min-w-0', compact ? 'justify-center' : 'justify-start')}
    >
      {compact ? null : 'Search'}
    </Button>
  );
}

export function useGlobalSearch() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'k'
      ) {
        event.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);
  return { open, setOpen };
}

function useSearchHits(query: string) {
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = globalThis.setTimeout(() => setDebounced(query), 150);
    return () => globalThis.clearTimeout(timer);
  }, [query]);
  const response = useQuery({
    queryKey: ['global-search', debounced],
    queryFn: ({ signal }) =>
      api<{ hits: SearchHit[]; partial?: boolean }>(
        '/api/discovery/search?' + new URLSearchParams({ q: debounced }),
        {
          signal,
        },
      ),
    enabled: debounced.length >= 2,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  return { response, current: debounced === query };
}

function grouped(results: readonly SearchResult[]) {
  const groups = new Map<string, { item: SearchResult; index: number }[]>();
  for (const item of results) {
    if (!groups.has(item.group)) groups.set(item.group, []);
    groups.get(item.group)?.push({ item, index: 0 });
  }
  let index = 0;
  return [...groups].map(([name, entries]) => ({
    name,
    entries: entries.map((entry) => ({ ...entry, index: index++ })),
  }));
}

export function GlobalSearch({ onClose }: Readonly<{ onClose: () => void }>) {
  const [text, setText] = useState('');
  const [selected, setSelected] = useState(0);
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const query = text.trim();
  const { response, current } = useSearchHits(query);
  const local = query.length >= 2;
  const results = local
    ? [
        ...(current ? (response.data?.hits ?? []).map(searchDestination) : []),
        ...featureMatches(query).slice(0, 6),
        ...searchHelpArticles(query)
          .slice(0, 6)
          .map((article) => ({
            id: 'help-' + article.id,
            title: article.title,
            group: 'Help',
            to: helpArticlePath(article.id),
          })),
      ]
    : [];
  const groups = grouped(results);
  const flat = groups.flatMap(({ entries }) => entries.map(({ item }) => item));
  const active = Math.min(selected, Math.max(0, flat.length - 1));
  const loading = local && (!current || response.isFetching);
  const choose = (item: SearchResult) => {
    onClose();
    void navigate(item.to);
  };

  return (
    <Dialog
      open
      onOpenChange={closeOnly(onClose)}
      title="Search TTSNative"
      size="lg"
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        input.current?.focus();
      }}
    >
      <Input
        ref={input}
        role="combobox"
        aria-label="Search books, voices, settings and help"
        aria-autocomplete="list"
        aria-controls={RESULTS}
        aria-expanded={flat.length > 0}
        aria-activedescendant={flat.length > 0 ? optionId(active) : undefined}
        placeholder="Find a book, voice, feature, or help topic"
        value={text}
        maxLength={120}
        onChange={(event) => {
          setText(event.target.value);
          setSelected(0);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && flat[active]) {
            event.preventDefault();
            choose(flat[active]);
          } else if (flat.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault();
            const next =
              (active + (event.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length;
            setSelected(next);
            document.getElementById(optionId(next))?.scrollIntoView?.({ block: 'nearest' });
          }
        }}
      />
      {local ? null : (
        <StatusRegion className="mt-3 text-sm text-muted">
          Enter at least two characters to search.
        </StatusRegion>
      )}
      {loading ? (
        <StatusRegion className="mt-3 text-sm text-muted">
          Searching the local library…
        </StatusRegion>
      ) : null}
      {current && response.isError && local ? (
        <StatusRegion className="mt-3 text-sm text-muted">
          The local library is unavailable. Help and settings still work.
        </StatusRegion>
      ) : null}
      {local && !loading && !response.isError && !flat.length ? (
        <StatusRegion className="mt-3 text-sm text-muted">
          No matches. Try a shorter name or a related word.
        </StatusRegion>
      ) : null}
      {current && response.data?.partial ? (
        <StatusRegion className="mt-3 text-sm text-muted">
          Some matches took too long. Try a more specific phrase.
        </StatusRegion>
      ) : null}
      {/* The editable combobox keeps focus in the query input and announces rich, grouped options.
          A native select takes its own focus, and a datalist cannot label these groups. */}
      <div // NOSONAR(typescript:S6819): combobox popup with labeled groups and option subtitles
        id={RESULTS}
        role="listbox"
        aria-label="Search results"
        className="mt-3 max-h-[55dvh] overflow-y-auto"
      >
        {groups.map(({ name, entries }) => (
          <div // NOSONAR(typescript:S6819): ARIA option group within the custom listbox
            key={name}
            role="group"
            aria-label={name}
            className="mb-3"
          >
            <p aria-hidden="true" className="px-2 py-1 text-xs font-semibold text-muted">
              {name}
            </p>
            {entries.map(({ item, index }) => (
              <button
                key={item.id}
                id={optionId(index)}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={index === active}
                className={cn(
                  'block w-full rounded-md px-3 py-2 text-left text-sm break-words',
                  index === active ? 'bg-accent-soft' : 'hover:bg-surface-2',
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(item)}
              >
                <span className="block font-medium">{item.title}</span>
                {item.subtitle ? (
                  <span className="block text-xs text-muted">{item.subtitle}</span>
                ) : null}
              </button>
            ))}
          </div>
        ))}
      </div>
    </Dialog>
  );
}
