// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Search, filter and sort the Voice Library.
 * Scope: Responsive catalog controls and choices taken from the current voice catalog.
 * Does NOT belong: Which voices match or how their grades are ordered (voiceCatalog.ts).
 */
import { Search } from 'lucide-react';
import { useMemo } from 'react';
import type { VoiceInfo } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { FilterSelect, SearchFilters } from '@/components/ui/SearchFilters';
import { DEFAULT_VOICE_FILTERS, voiceEngineLabel, voiceGrades } from './voiceCatalog';
import type { VoiceFilters, VoiceSort } from './voiceCatalog';

type Choice<Value extends string = string> = { value: Value; label: string };
const choice = (value: string, label = value): Choice => ({ value, label });
const SORTS: readonly Choice<VoiceSort>[] = [
  { value: 'catalog', label: 'Catalog order' },
  { value: 'grade', label: 'Highest grade first' },
  { value: 'name', label: 'Name A–Z' },
];

function options(voices: readonly VoiceInfo[]) {
  const languages = [...new Set(voices.map(({ language }) => language))].sort((a, b) =>
    a.localeCompare(b),
  );
  const engines = [...new Set(voices.map(({ engineId }) => engineId))]
    .map((id) => choice(id, voiceEngineLabel(id)))
    .sort((a, b) => a.label.localeCompare(b.label));
  return [
    {
      key: 'language',
      label: 'Language',
      choices: [choice('all', 'All languages'), ...languages.map((language) => choice(language))],
    },
    {
      key: 'gender',
      label: 'Gender',
      choices: [choice('all', 'Any'), choice('female', 'Female'), choice('male', 'Male')],
    },
    {
      key: 'source',
      label: 'Source',
      choices: [
        choice('all', 'All sources'),
        choice('built-in', 'Built-in'),
        choice('optional', 'Optional packs'),
        choice('custom', 'Your voices'),
      ],
    },
    {
      key: 'favorites',
      label: 'Favorites',
      choices: [choice('all', 'All voices'), choice('saved', 'Favorites only')],
    },
    { key: 'engine', label: 'Engine', choices: [choice('all', 'All engines'), ...engines] },
    {
      key: 'grade',
      label: 'Upstream grade',
      choices: [
        choice('all', 'All grades'),
        ...voiceGrades(voices).map((grade) => choice(grade)),
        choice('ungraded', 'Ungraded'),
      ],
    },
    {
      key: 'availability',
      label: 'Availability',
      choices: [
        choice('all', 'Any availability'),
        choice('available', 'Ready to use'),
        choice('unavailable', 'Unavailable'),
      ],
    },
  ] as const;
}

export function VoiceCatalogControls({
  all,
  filters,
  sort,
  setFilters,
  setSort,
}: Readonly<{
  all: readonly VoiceInfo[];
  filters: VoiceFilters;
  sort: VoiceSort;
  setFilters: (filters: VoiceFilters) => void;
  setSort: (sort: VoiceSort) => void;
}>) {
  const filterOptions = useMemo(() => options(all), [all]);
  const setFilter = (key: keyof VoiceFilters, value: string) =>
    setFilters({ ...filters, [key]: value });
  const activeCount =
    filterOptions.filter(({ key }) => filters[key] !== DEFAULT_VOICE_FILTERS[key]).length +
    Number(sort !== 'catalog');

  return (
    <SearchFilters
      activeCount={activeCount}
      search={
        <Field label="Search voices">
          {({ id }) => (
            <div className="relative">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle"
              />
              <Input
                id={id}
                placeholder="Search by name, language or engine"
                className="pl-9 max-sm:h-11"
                value={filters.query}
                onChange={(event) => setFilter('query', event.target.value)}
              />
            </div>
          )}
        </Field>
      }
    >
      <div className="grid grid-cols-2 content-start gap-3 lg:grid-cols-4">
        <FilterSelect
          label="Sort by"
          className="col-span-2 lg:col-span-1"
          value={sort}
          choices={SORTS}
          onChange={setSort}
        />
        {filterOptions.map(({ key, label, choices }) => (
          <FilterSelect
            key={key}
            label={label}
            value={filters[key]}
            choices={choices}
            onChange={(value) => setFilter(key, value)}
          />
        ))}
      </div>
      <Button
        size="sm"
        className="mt-3"
        disabled={!activeCount && !filters.query}
        onClick={() => {
          setFilters(DEFAULT_VOICE_FILTERS);
          setSort('catalog');
        }}
      >
        Reset filters and sort
      </Button>
    </SearchFilters>
  );
}
