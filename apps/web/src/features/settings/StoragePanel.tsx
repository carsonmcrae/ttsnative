// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Manage storage on the host computer.
 * Scope: Show usage, set a cache limit, inspect categories and confirm removals.
 * Does NOT belong: Measuring actual file usage or enforcing host privileges.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, describeError } from '@/api/client';
import type {
  CleanupResult,
  StorageCategory,
  StorageItem,
  StorageOverview,
  StoragePage,
} from '@/api/types';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Banner, ProgressBar, StatusRegion } from '@/components/ui/Feedback';
import { Field, Input, Select } from '@/components/ui/Field';
import { ImportedMediaPanel } from '@/features/imported-media/ImportedMediaPanel';
import { formatBytes, pluralize } from '@/lib/format';

const URL = '/api/system/storage';
const MB = 1024 ** 2;
const PAGE_SIZE = 30;
const labels: Record<StorageCategory, [string, string, string?]> = {
  originals: [
    'Original imported files',
    'Retained source bytes inside the library database. Older imports may only have reading text.',
    '/library',
  ],
  edits: ['Edit history', 'Saved original and replacement text, grouped by document.', '/library'],
  audio: ['Audio cache', 'Generated clips can be recreated during playback.'],
  exports: [
    'Completed exports',
    'Finished files saved by TTSNative. Review each file before deleting it.',
    '/exports',
  ],
  temporary: [
    'Incomplete exports',
    'Saved sentences can resume a stopped export. Only abandoned scratch files offer removal.',
    '/exports',
  ],
  models: [
    'Voice models',
    'Installed model packs. Review installed voices before removing an optional pack.',
    '/settings#engines',
  ],
  engines: [
    'Optional engine dependencies',
    'Local engine runtimes and their dependencies.',
    '/settings#engines',
  ],
  recordings: [
    'Voice Studio recordings',
    'Original takes and voice references. Keep a backup of recordings you want to keep.',
    '/studio',
  ],
  voices: ['Custom voices', 'Saved voice profiles, expression styles and tuning files.', '/voices'],
  books: [
    'Included-book downloads',
    'Downloaded originals can be removed separately from your library copies.',
    '/settings#included-books',
  ],
  media: ['Imported music and sound effects', 'Managed copies of your audio files.'],
  other: [
    'Other application data',
    'Library indexes, database overhead, checkpoints and other local files.',
  ],
};

type Action =
  | { kind: 'limit'; limitMb: number | null }
  | { kind: 'clear' }
  | { kind: 'item'; category: StorageCategory; item: StorageItem };

function runAction(action: Action) {
  if (action.kind === 'clear')
    return api<CleanupResult>('/api/system/cache/clear', { method: 'POST' });
  if (action.kind === 'limit')
    return api<CleanupResult>(URL + '/cache-limit', {
      method: 'PUT',
      json: { limitMb: action.limitMb },
    });
  return api<CleanupResult>(URL + '/cleanup', {
    method: 'POST',
    json: { category: action.category, itemId: action.item.id },
  });
}

function CacheAllocation({
  overview,
  used,
  request,
  busy,
}: Readonly<{
  overview: StorageOverview;
  used: number;
  request: (action: Action) => void;
  busy: boolean;
}>) {
  const [unit, setUnit] = useState(overview.cacheLimitBytes % (MB * 1024) === 0 ? 1024 : 1);
  const [amount, setAmount] = useState(String(overview.cacheLimitBytes / MB / unit));
  const value = Number(amount) * unit;
  const valid = Number.isInteger(value) && value >= 64 && value <= 65536;
  return (
    <div className="grid gap-3">
      <h3 className="font-semibold">Audio cache allocation</h3>
      <p>
        {formatBytes(used)} of {formatBytes(overview.cacheLimitBytes)} used
      </p>
      <ProgressBar value={used / Math.max(overview.cacheLimitBytes, 1)} label="Audio cache usage" />
      <p className="text-muted">
        A larger cache keeps more narration ready to replay. Reducing the limit removes the least
        recently used clips first. Clips in use stay until playback or export finishes.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Maximum cache size">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              min={64 / unit}
              max={65536 / unit}
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          )}
        </Field>
        <Field label="Unit">
          {({ id }) => (
            <Select
              id={id}
              value={unit}
              onChange={(e) => {
                const next = Number(e.target.value);
                setUnit(next);
                setAmount(String(value / next));
              }}
            >
              <option value={1}>MB</option>
              <option value={1024}>GB</option>
            </Select>
          )}
        </Field>
        <Button
          disabled={busy || !valid || value * MB === overview.cacheLimitBytes}
          onClick={() => request({ kind: 'limit', limitMb: value })}
        >
          Apply limit
        </Button>
      </div>
      {valid ? null : (
        <StatusRegion>Choose a size from 64 MB to 64 GB, in whole megabytes.</StatusRegion>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy || overview.cacheLimitBytes === overview.recommendedBytes}
          onClick={() => request({ kind: 'limit', limitMb: null })}
        >
          Restore recommended ({formatBytes(overview.recommendedBytes)})
        </Button>
        <Button disabled={busy || !used} onClick={() => request({ kind: 'clear' })}>
          Clear audio cache
        </Button>
      </div>
    </div>
  );
}

function ItemList({
  category,
  request,
  busy,
}: Readonly<{ category: StorageCategory; request: (a: Action) => void; busy: boolean }>) {
  const [offset, setOffset] = useState(0);
  const [sort, setSort] = useState('size');
  const [label, description, manage] = labels[category];
  const query = useQuery({
    queryKey: ['storage', category, sort, offset],
    queryFn: ({ signal }) =>
      api<StoragePage>(URL + '/' + category + '/items', {
        query: { sort, offset, limit: PAGE_SIZE },
        signal,
      }),
  });
  return (
    <section aria-label={label + ' details'} className="grid gap-2">
      <p>{description}</p>
      {manage ? (
        <Link className="text-accent-text underline" to={manage}>
          Manage {label.toLowerCase()}
        </Link>
      ) : null}
      <Field label="Sort items">
        {({ id }) => (
          <Select
            id={id}
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setOffset(0);
            }}
          >
            <option value="size">Largest first</option>
            <option value="recent">Most recently used or modified</option>
          </Select>
        )}
      </Field>
      {query.isPending ? <StatusRegion>Loading items…</StatusRegion> : null}
      {query.isError ? (
        <Banner tone="error" action={<Button onClick={() => void query.refetch()}>Retry</Button>}>
          {describeError(query.error)}
        </Banner>
      ) : null}
      {query.data ? (
        <>
          <ul className="max-h-72 divide-y divide-line overflow-auto">
            {query.data.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0 break-all">
                  {category === 'originals' || category === 'edits' ? (
                    <Link className="text-accent-text underline" to={'/read/' + item.id}>
                      {item.name}
                    </Link>
                  ) : (
                    item.name
                  )}
                  <div className="text-xs text-muted">
                    {formatBytes(item.bytes)}
                    {item.touched ? ' · ' + new Date(item.touched).toLocaleString() : ''}
                  </div>
                </div>
                {item.removable ? (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => request({ kind: 'item', category, item })}
                  >
                    Remove {item.name}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {query.data.items.length === 0 ? <p>No items on this page.</p> : null}
          {offset > 0 || query.data.total > PAGE_SIZE ? (
            <div className="flex items-center gap-2">
              <Button disabled={!offset} onClick={() => setOffset(offset - PAGE_SIZE)}>
                Previous
              </Button>
              <Button
                disabled={offset + PAGE_SIZE >= query.data.total}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function StorageResult({ result }: Readonly<{ result: CleanupResult }>) {
  return (
    <StatusRegion>
      {formatBytes(result.recoveredBytes ?? 0)} recovered.{' '}
      {pluralize(result.removedEntries ?? 0, 'file')} removed.
      {result.activeEntries ? ' ' + pluralize(result.activeEntries, 'active item') + ' kept.' : ''}
      {result.failedEntries
        ? ' ' +
          pluralize(result.failedEntries, 'item') +
          ' could not be removed. Close open files and retry.'
        : ''}
    </StatusRegion>
  );
}

function confirmation(action: Action) {
  switch (action.kind) {
    case 'clear':
      return {
        title: 'Clear the audio cache?',
        description:
          'Generated narration will be regenerated as you listen. Documents, voices and completed exports stay in your library.',
        confirmLabel: 'Clear cache',
      };
    case 'limit':
      return {
        title: 'Reduce the audio cache?',
        description:
          'The oldest unused clips will be removed to fit the new limit. Active audio stays available until it finishes.',
        confirmLabel: 'Apply limit',
      };
    case 'item':
      return {
        title: 'Remove this file?',
        description: `${action.item.name} (${formatBytes(action.item.bytes)}) will be deleted from managed storage.`,
        confirmLabel: 'Remove file',
      };
  }
}

function StorageCategories({
  data,
  request,
  busy,
}: Readonly<{ data: StorageOverview; request: (action: Action) => void; busy: boolean }>) {
  const [category, setCategory] = useState<StorageCategory | null>(null);
  return (
    <div>
      <h3 className="font-semibold">Storage by category</h3>
      <p className="mt-1 text-muted">
        Only generated audio is cleared with the cache. Documents, recordings and finished exports
        are managed separately.
      </p>
      {data.unreadable ? (
        <Banner tone="warning">Some files could not be measured. Sizes shown are partial.</Banner>
      ) : null}
      <ul className="mt-2 divide-y divide-line">
        {data.categories.map((row) => (
          <li key={row.category}>
            <button
              className="flex w-full flex-wrap items-center justify-between gap-2 rounded-sm py-2 text-left focus-visible:outline-2"
              aria-expanded={category === row.category}
              onClick={() => setCategory(category === row.category ? null : row.category)}
            >
              <span className="font-medium text-accent-text">{labels[row.category][0]}</span>
              <span className="text-muted">
                {pluralize(row.count, 'item')} · {formatBytes(row.bytes)}
              </span>
            </button>
            {category === row.category ? (
              <ItemList category={category} request={request} busy={busy} />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StoragePanel() {
  const client = useQueryClient();
  const overview = useQuery({
    queryKey: ['storage', 'overview'],
    queryFn: ({ signal }) => api<StorageOverview>(URL, { signal }),
  });
  const [pending, setPending] = useState<Action | null>(null);
  const change = useMutation({
    mutationFn: runAction,
    onSuccess: async () => {
      setPending(null);
      await Promise.all(
        ['storage', 'system', 'exports'].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
    onError: () => setPending(null),
  });
  const data = overview.data;
  if (!data)
    return overview.isError ? (
      <Banner tone="error" action={<Button onClick={() => void overview.refetch()}>Retry</Button>}>
        {describeError(overview.error)}
      </Banner>
    ) : (
      <StatusRegion>Measuring local storage…</StatusRegion>
    );
  const used = data.categories.find((row) => row.category === 'audio')?.bytes ?? 0;
  const request = (action: Action) => {
    if (
      action.kind === 'limit' &&
      (action.limitMb === null ? data.recommendedBytes : action.limitMb * MB) >= used
    )
      change.mutate(action);
    else setPending(action);
  };
  const result = change.data;
  return (
    <div className="grid min-w-0 gap-5 text-sm">
      <p className="break-all text-muted">Data folder: {data.dataDir}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>{formatBytes(data.freeBytes)} free on this disk</p>
        <Button
          size="sm"
          loading={overview.isFetching}
          onClick={() => void client.invalidateQueries({ queryKey: ['storage'] })}
        >
          Refresh usage
        </Button>
      </div>
      <CacheAllocation
        key={data.cacheLimitBytes}
        overview={data}
        used={used}
        request={request}
        busy={change.isPending}
      />
      {change.isPending ? <StatusRegion>Updating storage…</StatusRegion> : null}
      {result ? <StorageResult result={result} /> : null}
      {change.isError ? <Banner tone="error">{describeError(change.error)}</Banner> : null}
      <StorageCategories data={data} request={request} busy={change.isPending} />
      <ImportedMediaPanel />
      {pending ? (
        <ConfirmDialog
          open
          onOpenChange={() => setPending(null)}
          {...confirmation(pending)}
          busy={change.isPending}
          onConfirm={() => change.mutate(pending)}
        />
      ) : null}
    </div>
  );
}
