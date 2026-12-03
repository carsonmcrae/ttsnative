// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Manage storage on the host computer.
 * Scope: Show usage, set a cache limit, inspect categories and confirm removals.
 * Does NOT belong: Measuring actual file usage or enforcing host privileges.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { useState } from 'react';
import { FolderClosed, HardDrive } from 'lucide-react';
import { Link } from 'react-router';
import { useIncludedBooks } from '@/api/catalogQueries';
import { api, describeError } from '@/api/client';
import type { CleanupResult, StorageOverview } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { announceOperation, operationCallback } from '@/lib/operationSounds';
import { Banner, ProgressBar, StatusRegion } from '@/components/ui/Feedback';
import { Field, Input, Select } from '@/components/ui/Field';
import { usePlayer } from '@/features/player/PlayerProvider';
import { formatBytes, pluralize } from '@/lib/format';
import {
  runStorageAction,
  storageConfirmation,
  storageUrl,
  type StorageAction,
} from './StorageActions';
import { StorageCategories } from './StorageCategories';

const MB = 1024 ** 2;

function CacheAllocation({
  overview,
  used,
  request,
  busy,
}: Readonly<{
  overview: StorageOverview;
  used: number;
  request: (action: StorageAction) => void;
  busy: boolean;
}>) {
  const [unit, setUnit] = useState(overview.cacheLimitBytes % (MB * 1024) === 0 ? 1024 : 1);
  const [amount, setAmount] = useState(String(overview.cacheLimitBytes / MB / unit));
  const value = Number(amount) * unit;
  const valid = Number.isInteger(value) && value >= 64 && value <= 65536;
  return (
    <div className="grid gap-3 border-b border-line pb-5">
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
        <Field label="Maximum cache size" className="w-40">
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

export function StoragePanel() {
  const client = useQueryClient();
  const { controller } = usePlayer();
  const { data: included } = useIncludedBooks();
  const overview = useQuery({
    queryKey: ['storage', 'overview'],
    queryFn: ({ signal }) => api<StorageOverview>(storageUrl, { signal }),
  });
  const [pending, setPending] = useState<StorageAction | null>(null);
  const change = useMutation({
    mutationFn: runStorageAction,
    onSuccess: (result, action) => {
      if (typeof result === 'string') announceOperation('deleted');
      else if (result.failedEntries)
        announceOperation(result.removedEntries ? 'partial' : 'failed');
      else if (action.kind === 'limit') announceOperation('completed');
      else if (result.removedEntries) announceOperation('deleted');
      if (action.kind === 'document' && controller.getState().document?.id === action.item.id) {
        controller.unload();
      }
    },
    onError: operationCallback('failed'),
    onSettled: async (_result, _error, action) => {
      setPending(null);
      const updated: Record<StorageAction['kind'], readonly string[]> = {
        clear: [],
        limit: [],
        item: ['exports'],
        document: ['documents', 'global-search', 'library'],
        media: ['imported-media', 'media-assignments', 'global-search'],
        books: ['library'],
        backup: ['portable-backups'],
      };
      await Promise.all(
        ['storage', 'system', ...updated[action.kind]].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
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
  const request = (action: StorageAction) => {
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
      <div className="grid gap-3 rounded-[var(--radius-lg)] bg-surface-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 font-semibold">
            <HardDrive size={18} aria-hidden="true" className="text-accent-text" />
            {formatBytes(data.freeBytes)} free on this disk
          </p>
          <Button
            size="sm"
            loading={overview.isFetching}
            onClick={() =>
              void Promise.all(
                ['storage', 'library', 'imported-media', 'portable-backups'].map((key) =>
                  client.invalidateQueries({ queryKey: [key] }),
                ),
              )
            }
          >
            Refresh usage
          </Button>
        </div>
        <p className="flex items-start gap-2 text-xs [overflow-wrap:anywhere] text-muted">
          <FolderClosed size={15} className="shrink-0" aria-hidden="true" />
          <span>Data folder: {data.dataDir}</span>
        </p>
      </div>
      {included && included.bundledCount > 0 ? (
        <p>
          {pluralize(included.bundledCount, 'installation EPUB')} ·{' '}
          {formatBytes(included.bundledBytes)} outside your data folder.{' '}
          <Link to="/settings#included-books" className="text-accent-text underline">
            Included books settings
          </Link>
        </p>
      ) : null}
      <p className="text-muted">
        Original files, reading text and edits show what is stored inside the library database. Its
        file can keep freed space for reuse after deletion.
      </p>
      <CacheAllocation
        key={data.cacheLimitBytes}
        overview={data}
        used={used}
        request={request}
        busy={change.isPending}
      />
      {change.isPending ? <StatusRegion>Updating storage…</StatusRegion> : null}
      {typeof result === 'string' ? <StatusRegion>{result}</StatusRegion> : null}
      {result && typeof result !== 'string' ? <StorageResult result={result} /> : null}
      {change.isError ? <FailureBanner error={change.error} /> : null}
      <StorageCategories data={data} request={request} busy={change.isPending} />
      {pending ? (
        <ConfirmDialog
          open
          onOpenChange={() => setPending(null)}
          {...storageConfirmation(pending)}
          busy={change.isPending}
          onConfirm={() => change.mutate(pending)}
        />
      ) : null}
    </div>
  );
}
