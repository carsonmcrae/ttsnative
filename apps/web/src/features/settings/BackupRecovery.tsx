// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give library owners a way to create, verify and restore local database checkpoints.
 * Scope: On-computer Settings actions and disclosure of the files a checkpoint protects.
 * Does NOT belong: Changing the active library or copying external voice and export files.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, describeError } from '@/api/client';
import type { components } from '@/api/schema.gen';
import { Button } from '@/components/ui/Button';
import { Banner } from '@/components/ui/Feedback';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { formatBytes } from '@/lib/format';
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
  const list = useQuery({ queryKey: ['recovery'], queryFn: () => api<Checkpoint[]>(base) });
  const action = useMutation({ mutationFn: perform, onSuccess: () => list.refetch() });
  const error = action.error ?? list.error;
  return (
    <div className="mt-3 grid gap-3">
      <p>
        Database checkpoints include reading text, notes, casts, library organization and server
        settings. They are kept in the recovery folder on this computer. They contain private
        information.
      </p>
      <p>
        Keep separate copies of your recordings, covers, finished audiobooks and unfinished exports.
        Checkpoints also exclude downloaded models, cached audio and each device’s settings.
      </p>
      <Button disabled={action.isPending} onClick={() => action.mutate({ kind: 'create' })}>
        Create database checkpoint
      </Button>
      {error && <Banner tone="error">{describeError(error)}</Banner>}
      <p role="status">{action.isPending ? 'Working…' : action.data}</p>
      {list.data?.length === 0 && <p>No database checkpoints yet.</p>}
      {list.data?.map(({ id, manifest, compatible }) => (
        <div key={id} className="flex flex-wrap items-center gap-2 border-t border-line py-2">
          <p className="grow">
            {manifest
              ? `${new Date(manifest.createdAt).toLocaleString()} · ${formatBytes(manifest.size)} · Schema ${manifest.sourceSchema}`
              : 'Damaged checkpoint manifest'}
            {manifest && !compatible && ' · Requires a newer app'}
          </p>
          <Button
            disabled={!compatible || action.isPending}
            onClick={() => action.mutate({ kind: 'verify', id })}
          >
            Verify
          </Button>
          <Button
            disabled={!compatible || action.isPending}
            onClick={() => action.mutate({ kind: 'restore-copy', id })}
          >
            Restore to a new folder
          </Button>
        </div>
      ))}
      <p>
        Restoring creates a separate database copy. Keep the current library and its media together
        when recovering.
      </p>
    </div>
  );
}

export function BackupRecovery() {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-line pt-3 text-sm">
      <h3>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          Backup &amp; Recovery
        </button>
      </h3>
      {open &&
        (onThisComputer() ? (
          <>
            <Checkpoints />
            <PortableBackups />
          </>
        ) : (
          <p>Manage backups on the computer running TTSNative.</p>
        ))}
    </div>
  );
}
