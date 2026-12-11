// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give library owners a way to create, verify and restore local database checkpoints.
 * Scope: On-computer Settings actions and disclosure of the files a checkpoint protects.
 * Does NOT belong: Changing the active library or copying external voice and export files.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DatabaseBackup } from 'lucide-react';
import { useLocation } from 'react-router';
import { api, describeError } from '@/api/client';
import type { components } from '@/api/schema.gen';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { formatBytes } from '@/lib/format';
import { DevicePreferenceBackups } from './DevicePreferenceBackups';
import { ManuscriptProtection } from './ManuscriptProtection';
import { PortableBackups } from './PortableBackups';

const base = '/api/recovery';
type Checkpoint = components['schemas']['CheckpointInfo'];
type Action = { kind: 'create' } | { kind: 'verify' | 'restore-copy'; id: string };

async function perform(action: Action) {
  if (action.kind === 'create') {
    await api(base, { method: 'POST' });
    return 'Checkpoint created and its restored copy verified.';
  }
  const path = `${base}/${action.id}/${action.kind}`;
  if (action.kind === 'verify') {
    await api(path, { method: 'POST' });
    return 'Checksum, database integrity and relationships verified.';
  }
  const copy = await api<{ directory: string }>(path, { method: 'POST' });
  return `Verified database copy saved to ${copy.directory}. Your current library is still open.`;
}

function Checkpoints() {
  const cache = useQueryClient();
  const list = useQuery({ queryKey: ['recovery'], queryFn: () => api<Checkpoint[]>(base) });
  const action = useMutation({
    mutationFn: perform,
    onSuccess: () =>
      Promise.all([list.refetch(), cache.invalidateQueries({ queryKey: ['storage'] })]),
  });
  const error = action.error ?? list.error;
  return (
    <section
      aria-labelledby="checkpoint-heading"
      className="grid min-w-0 gap-3 border-t border-line pt-5"
    >
      <div>
        <h3 id="checkpoint-heading" className="font-semibold">
          Database checkpoints
        </h3>
        <p className="mt-1 max-w-prose text-muted">
          Save a local copy of your reading text, notes, casts, library organization and server
          settings. To back up recordings, covers and other media, use a portable backup.
        </p>
      </div>
      <Button
        className="justify-self-start"
        icon={<DatabaseBackup size={16} aria-hidden="true" />}
        disabled={action.isPending}
        onClick={() => action.mutate({ kind: 'create' })}
      >
        Create database checkpoint
      </Button>
      {error ? <Banner tone="error">{describeError(error)}</Banner> : null}
      <StatusRegion className="wrap-anywhere text-muted empty:sr-only">
        {action.isPending ? 'Working…' : action.data}
      </StatusRegion>
      {list.data?.length === 0 ? <p className="text-muted">No database checkpoints yet.</p> : null}
      <ul className="divide-y divide-line rounded-[var(--radius-md)] border border-line empty:hidden">
        {list.data?.map(({ id, manifest, compatible }) => (
          <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
            <p className="min-w-32 grow text-muted">
              {manifest
                ? `${new Date(manifest.createdAt).toLocaleString()} · ${formatBytes(manifest.size)} · Schema ${manifest.sourceSchema}`
                : 'Damaged checkpoint manifest'}
              {manifest && !compatible && ' · Requires a newer app'}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={!compatible || action.isPending}
                onClick={() => action.mutate({ kind: 'verify', id })}
              >
                Verify
              </Button>
              <Button
                size="sm"
                disabled={!compatible || action.isPending}
                onClick={() => action.mutate({ kind: 'restore-copy', id })}
              >
                Restore to a new folder
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="max-w-prose text-muted">
        Restoring creates a separate database copy. Keep the current library and its media together
        when recovering.
      </p>
    </section>
  );
}

export function BackupRecovery() {
  const { search } = useLocation();
  const beforeUpdate = new URLSearchParams(search).get('backup') === 'update';
  if (!onThisComputer())
    return <p className="text-sm text-muted">Manage backups on the computer running TTSNative.</p>;
  return (
    <div className="grid min-w-0 gap-5 text-sm">
      {!beforeUpdate ? <ManuscriptProtection /> : null}
      <PortableBackups key={String(beforeUpdate)} beforeUpdate={beforeUpdate} />
      {beforeUpdate ? <ManuscriptProtection /> : null}
      <DevicePreferenceBackups />
      <Checkpoints />
    </div>
  );
}
