// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The background-music library: browse, preview and choose a track.
 * Scope: A responsive dialog with searchable and sortable track details, preview, radio selection,
 *   per-track load errors and a link to the music credits.
 * Does NOT belong: Turning music on or the volume (MusicMenu), or playing audio (session.ts).
 */
import { Check, Play, Search, Square } from 'lucide-react';
import { useId, useState } from 'react';
import { Button, IconButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { Badge, StatusRegion } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Field';
import { FilterSelect, SearchFilters } from '@/components/ui/SearchFilters';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { reportError } from '@/lib/errorReports';
import { formatClock, pluralize } from '@/lib/format';
import type { MusicCategory, MusicTrack } from './library';
import { CATEGORIES, categoryLabel, TRACKS } from './library';
import { useMusic } from './MusicProvider';

type Category = MusicCategory | 'all';
type Sort = 'catalog' | 'title' | 'shortest' | 'longest';

const SORTS: readonly { value: Sort; label: string }[] = [
  { value: 'catalog', label: 'Library order' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'shortest', label: 'Shortest first' },
  { value: 'longest', label: 'Longest first' },
];

const ORDER: Record<Exclude<Sort, 'catalog'>, (a: MusicTrack, b: MusicTrack) => number> = {
  title: (a, b) => a.title.localeCompare(b.title),
  shortest: (a, b) => a.durationSeconds - b.durationSeconds,
  longest: (a, b) => b.durationSeconds - a.durationSeconds,
};

function searchTracks(query: string, category: Category) {
  const terms = query.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean);
  return TRACKS.filter((track) => {
    if (category !== 'all' && track.category !== category) return false;
    const text = [track.title, track.creator, categoryLabel(track.category), track.licence.name]
      .join(' ')
      .normalize('NFC')
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

function TrackRow({ track, name }: Readonly<{ track: MusicTrack; name: string }>) {
  const { music, state } = useMusic();
  const details = useId();
  const selected = state.trackId === track.id;
  const previewing = state.previewId === track.id;
  const loading = state.loadingId === track.id;
  const error = state.error?.trackId === track.id ? state.error : null;
  const previewIcon = previewing ? <Square size={14} fill="currentColor" /> : <Play size={15} />;
  return (
    <li className="flex flex-col px-2 py-1.5">
      <div className="flex items-center gap-2">
        <IconButton
          label={previewing ? `Stop the preview of ${track.title}` : `Preview ${track.title}`}
          icon={loading ? <Spinner size={15} /> : previewIcon}
          variant="secondary"
          className="max-sm:size-11"
          active={previewing}
          aria-busy={loading}
          onClick={() => music.preview(previewing ? null : track.id)}
        />
        <label
          className={cn(
            'flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] px-2.5 py-2',
            'has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-accent',
            selected ? 'bg-accent-soft' : 'hover:bg-surface-2',
          )}
        >
          <input
            type="radio"
            name={name}
            aria-label={track.title}
            aria-describedby={details}
            className="sr-only"
            checked={selected}
            onChange={() => music.selectTrack(track.id)}
          />
          <span
            id={details}
            className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_3.5rem]"
          >
            <span className="min-w-0 max-md:col-span-2">
              <span
                className={cn(
                  'block text-sm leading-snug font-semibold wrap-anywhere',
                  selected && 'text-accent-text',
                )}
                aria-hidden="true"
              >
                {track.title}
              </span>
              <span className="mt-0.5 block text-xs wrap-anywhere text-muted">{track.creator}</span>
            </span>
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <Badge>{categoryLabel(track.category)}</Badge>
              <span>{track.licence.name}</span>
            </span>
            <span className="text-right text-xs text-muted tabular-nums">
              {formatClock(track.durationSeconds)}
            </span>
          </span>
          <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center">
            {selected ? <Check size={17} className="text-accent-text" /> : null}
          </span>
        </label>
      </div>
      {error ? (
        <div role="alert" className="ml-12 px-2.5 pt-1 text-[13px] font-medium text-danger">
          <p>{error.message}</p>
          <ErrorReference report={reportError(error, 'runtime', 'music_playback_failed')} />
        </div>
      ) : null}
    </li>
  );
}

export function MusicLibrary({
  open,
  onOpenChange,
  restoreFocus,
}: Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restoreFocus: () => void;
}>) {
  const { music, state } = useMusic();
  const [category, setCategory] = useState<Category>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('catalog');
  const name = useId();
  const shown = searchTracks(query, category);
  if (sort !== 'catalog') shown.sort(ORDER[sort]);
  const categories = [
    { value: 'all', label: 'All categories' } as const,
    ...CATEGORIES.filter(({ id }) => TRACKS.some((track) => track.category === id)).map(
      ({ id, label }) => ({ value: id, label }),
    ),
  ];
  const updateSearch = (nextQuery: string, nextCategory: Category) => {
    const preview = state.previewId;
    if (preview && !searchTracks(nextQuery, nextCategory).some((track) => track.id === preview))
      music.preview(null);
    setQuery(nextQuery);
    setCategory(nextCategory);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // The dialog only ever asks to close: a preview stops with it.
        music.preview(null);
        onOpenChange(next);
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        restoreFocus();
      }}
      title="Music library"
      description="Pick what plays quietly under the narration. Preview a track to hear it first."
      size="xl"
      fixedBody
      footer={
        <p className="text-[13px] text-muted sm:mr-auto">
          Every track is free to share and use.{' '}
          <a
            href="/music/CREDITS.md"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-accent-text underline-offset-2 hover:underline"
          >
            Credits and licences
          </a>
        </p>
      }
    >
      <div className="-mx-1 min-h-0 scrollbar-thin overflow-y-auto px-1">
        <SearchFilters
          activeCount={Number(category !== 'all') + Number(sort !== 'catalog')}
          search={
            <div className="relative">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle"
              />
              <Input
                type="search"
                aria-label="Search music"
                placeholder="Search music"
                value={query}
                onChange={(event) => updateSearch(event.target.value, category)}
                className="pl-9 max-sm:h-11"
              />
            </div>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <FilterSelect
              label="Category"
              value={category}
              choices={categories}
              onChange={(next) => updateSearch(query, next)}
            />
            <FilterSelect label="Sort by" value={sort} choices={SORTS} onChange={setSort} />
          </div>
        </SearchFilters>
        <StatusRegion className="mt-3 mb-2 px-1 text-xs text-muted">
          {pluralize(shown.length, 'track')}
        </StatusRegion>
        {shown.length ? (
          <fieldset className="min-w-0 rounded-[var(--radius-lg)] border border-line">
            <legend className="sr-only">Background track</legend>
            <ul className="divide-y divide-line">
              {shown.map((track) => (
                <TrackRow key={track.id} track={track} name={name} />
              ))}
            </ul>
          </fieldset>
        ) : (
          <div className="rounded-[var(--radius-lg)] border border-line bg-surface-2 p-4">
            <p className="text-sm font-medium">No matching tracks</p>
            <p className="mt-1 mb-3 text-sm text-muted">
              Try a different search or clear the filters.
            </p>
            <Button
              size="sm"
              className="max-sm:h-11"
              onClick={() => {
                updateSearch('', 'all');
                setSort('catalog');
              }}
            >
              Clear search and filters
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
