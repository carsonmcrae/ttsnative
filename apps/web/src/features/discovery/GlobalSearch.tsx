// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Search TTSNative from anywhere with a keyboard or touch.
 * Scope: Debounced local catalog requests, offline help and feature suggestions, and result navigation.
 * Does NOT belong: Building the server search index or editing any search result.
 */
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  Bookmark,
  CircleHelp,
  LibraryBig,
  MessageSquare,
  Mic,
  Music2,
  Search,
  SlidersHorizontal,
  Tag,
  TextSearch,
  Users,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { closeOnly, Dialog } from '@/components/ui/Dialog';
import { StatusRegion } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Field';
import { Listbox, ListboxOption } from '@/components/ui/Listbox';
import { helpArticlePath, searchHelpArticles } from '@/features/help/articles';
import { cn } from '@/lib/cn';
import { useDebounced } from '@/lib/useDebounced';
import { featureMatches, searchDestination } from './searchRoutes';
import type { SearchHit, SearchResult } from './searchRoutes';

const RESULTS = 'global-search-results';
const optionId = (index: number) => 'global-search-result-' + index;
const GROUP_ICONS = {
  'Books and documents': BookOpen,
  'Inside documents': TextSearch,
  'Included books': LibraryBig,
  Voices: AudioLines,
  Characters: Users,
  'Saved casts': Users,
  'Bookmarks and notes': Bookmark,
  'Document comments': MessageSquare,
  'Imported audio': Music2,
  'Library tags': Tag,
  Pronunciations: Mic,
  'Dialogue tags': MessageSquare,
  Settings: SlidersHorizontal,
  Actions: Zap,
  Help: CircleHelp,
} satisfies Record<SearchResult['group'], typeof Search>;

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
  const debounced = useDebounced(query, 150);
  const wanted = debounced === query ? debounced : '';
  const response = useQuery({
    queryKey: ['global-search', wanted],
    queryFn: ({ signal }) =>
      api<{ hits: SearchHit[]; partial?: boolean }>(
        '/api/discovery/search?' + new URLSearchParams({ q: wanted }),
        {
          signal,
        },
      ),
    enabled: wanted.length >= 2,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  return { response, current: debounced === query };
}

function grouped(results: readonly SearchResult[]) {
  const groups = new Map<SearchResult['group'], { item: SearchResult; index: number }[]>();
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

function SearchResultGroups({
  groups,
  active,
  choose,
}: Readonly<{
  groups: ReturnType<typeof grouped>;
  active: number;
  choose: (item: SearchResult) => void;
}>) {
  return (
    <Listbox
      id={RESULTS}
      label="Search results"
      className="mt-3 min-h-0 flex-1 scrollbar-thin overflow-y-auto pr-1"
    >
      {groups.map(({ name, entries }, groupIndex) => {
        const Icon = GROUP_ICONS[name];
        const labelId = RESULTS + '-group-' + groupIndex;
        return (
          <div key={name} role="group" aria-labelledby={labelId} className="mb-3 last:mb-0">
            <div
              id={labelId}
              className="mb-1 flex items-center gap-2 px-1 text-xs font-semibold text-muted"
            >
              <Icon size={14} aria-hidden="true" />
              {name}
            </div>
            <div className="divide-y divide-line overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface-2">
              {entries.map(({ item, index }) => (
                <ListboxOption
                  key={item.id}
                  id={optionId(index)}
                  tabIndex={-1}
                  selected={index === active}
                  className={cn(
                    'grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-l-2 px-3 py-2 text-left text-sm',
                    index === active
                      ? 'border-l-accent bg-accent-soft'
                      : 'border-l-transparent hover:bg-surface-3',
                  )}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(item)}
                >
                  <span className="min-w-0 break-words">
                    <span className="block font-medium">{item.title}</span>
                    {item.subtitle ? (
                      <span className="mt-0.5 block text-xs text-muted">{item.subtitle}</span>
                    ) : null}
                  </span>
                  <ArrowRight size={15} aria-hidden="true" className="text-subtle" />
                </ListboxOption>
              ))}
            </div>
          </div>
        );
      })}
    </Listbox>
  );
}

export function GlobalSearch({ onClose }: Readonly<{ onClose: () => void }>) {
  const [text, setText] = useState('');
  const [selectedId, setSelectedId] = useState<string>();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const query = text.trim();
  const { response, current } = useSearchHits(query);
  const local = query.length >= 2;
  const results: SearchResult[] = local
    ? [
        ...(current ? (response.data?.hits ?? []).map(searchDestination) : []),
        ...featureMatches(query).slice(0, 6),
        ...searchHelpArticles(query)
          .slice(0, 6)
          .map((article): SearchResult => ({
            id: 'help-' + article.id,
            title: article.title,
            group: 'Help',
            to: helpArticlePath(article.id),
          })),
      ]
    : [];
  const groups = grouped(results);
  const flat = groups.flatMap(({ entries }) => entries.map(({ item }) => item));
  const active = Math.max(
    0,
    flat.findIndex(({ id }) => id === selectedId),
  );
  const loading = local && (!current || response.isFetching);
  let status = '';
  if (!local) status = 'Enter at least two characters to search.';
  else if (loading) status = 'Searching the local library…';
  else if (response.isError)
    status = 'The local library is unavailable. Help and settings still work.';
  else if (response.data?.partial)
    status = 'Some matches took too long. Try a more specific phrase.';
  else if (!flat.length) status = 'No matches. Try a shorter name or a related word.';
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
      fixedBody
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        input.current?.focus();
      }}
    >
      <div className="relative shrink-0">
        <Search
          size={16}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
        />
        <Input
          ref={input}
          role="combobox"
          aria-label="Search books, voices, settings and help"
          aria-autocomplete="list"
          aria-controls={RESULTS}
          aria-expanded={flat.length > 0}
          aria-activedescendant={flat.length > 0 ? optionId(active) : undefined}
          placeholder="Find a book, voice, feature, or help topic"
          className="w-full pl-9"
          value={text}
          maxLength={120}
          onChange={(event) => {
            setText(event.target.value);
            setSelectedId(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && flat[active]) {
              event.preventDefault();
              choose(flat[active]);
            } else if (flat.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
              event.preventDefault();
              const next =
                (active + (event.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length;
              setSelectedId(flat[next]?.id);
              document.getElementById(optionId(next))?.scrollIntoView?.({ block: 'nearest' });
            }
          }}
        />
      </div>
      <StatusRegion
        className={cn(
          'shrink-0 text-sm text-muted',
          status ? 'mt-3' : 'sr-only',
          flat.length > 0 && 'order-last',
        )}
      >
        {status}
      </StatusRegion>
      <SearchResultGroups groups={groups} active={active} choose={choose} />
    </Dialog>
  );
}
