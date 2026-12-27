// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Configure independently stored manuscript backups on the host computer.
 * Scope: Destination controls, manual backup and per-manuscript status.
 * Does NOT belong: Reading archives or recovering content into the Writing Desk.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FolderOpen, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { describeError } from '@/api/client';
import {
  backUpManuscripts,
  chooseManuscriptBackupFolder,
  openManuscriptBackupFolder,
  protectionKey,
  protectionLabels,
  saveProtection,
  snapshotsKey,
  useManuscriptProtection,
  type Protection,
  type SettingsUpdate,
} from '@/api/manuscriptProtection';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { manuscriptDate } from '@/features/manuscripts/manuscriptData';
import { ManuscriptRecovery } from './ManuscriptRecovery';

type Action = { kind: 'settings'; settings: SettingsUpdate } | { kind: 'backup' | 'open' };

async function perform(action: Action): Promise<Protection | undefined> {
  if (action.kind === 'settings') return saveProtection(action.settings);
  if (action.kind === 'backup') return backUpManuscripts();
  await openManuscriptBackupFolder();
}

function BackupFolder({
  result,
  busy,
  directory,
  setEditedDirectory,
  onAction,
}: Readonly<{
  result: Protection;
  busy: boolean;
  directory: string;
  setEditedDirectory: (path: string) => void;
  onAction: (action: Action) => void;
}>) {
  const picker = useMutation({
    mutationFn: chooseManuscriptBackupFolder,
    onSuccess: ({ directory: chosen }) => {
      if (chosen !== null) setEditedDirectory(chosen);
    },
  });
  const locked = busy || picker.isPending;
  return (
    <form
      className="grid max-w-3xl gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onAction({
          kind: 'settings',
          settings: { enabled: result.enabled, directory: directory.trim() },
        });
      }}
    >
      <Field
        label="Manuscript backup folder"
        hint="Choose a folder or enter its full path, then save the new location."
      >
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            value={directory}
            onChange={(event) => setEditedDirectory(event.currentTarget.value)}
            spellCheck={false}
            disabled={locked}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        {result.canChooseDirectory ? (
          <Button disabled={locked} loading={picker.isPending} onClick={() => picker.mutate()}>
            Choose folder
          </Button>
        ) : null}
        <Button
          type="submit"
          disabled={locked || !directory.trim() || directory.trim() === result.directory}
        >
          Save backup folder
        </Button>
        <Button
          disabled={locked}
          onClick={() =>
            onAction({
              kind: 'settings',
              settings: { enabled: result.enabled, directory: null },
            })
          }
        >
          Use default folder
        </Button>
        <Button
          disabled={locked || !result.directory}
          icon={<FolderOpen size={16} />}
          onClick={() => onAction({ kind: 'open' })}
        >
          Open backup folder
        </Button>
      </div>
      {picker.error ? <Banner tone="error">{describeError(picker.error)}</Banner> : null}
    </form>
  );
}

export function ManuscriptProtection() {
  const cache = useQueryClient();
  const protection = useManuscriptProtection();
  const [editedDirectory, setEditedDirectory] = useState<string>();
  const result = protection.data;
  const action = useMutation({
    mutationFn: perform,
    onSuccess: async (data, { kind }) => {
      if (kind === 'open') return;
      await cache.cancelQueries({ queryKey: protectionKey, exact: true });
      cache.setQueryData(protectionKey, data);
      void cache.invalidateQueries({ queryKey: snapshotsKey });
      if (kind === 'settings') setEditedDirectory(undefined);
    },
  });
  const error = action.error ?? protection.error;
  const busy = action.isPending;
  const directory = editedDirectory ?? result?.directory ?? '';
  let status = '';
  if (busy) status = 'Working…';
  else if (action.isSuccess && action.variables.kind === 'settings')
    status = 'Backup settings saved.';
  else if (action.isSuccess && action.variables.kind === 'backup' && !result?.error)
    status = 'Manual backup finished. Check each manuscript below.';

  return (
    <section aria-labelledby="manuscript-protection-heading" className="grid min-w-0 gap-4">
      <div>
        <h3 id="manuscript-protection-heading" className="font-semibold">
          Manuscript protection
        </h3>
        <p className="mt-1 max-w-prose text-muted">
          TTSNative saves recoverable copies of your manuscripts outside the application folder.
          Choose a separate drive to protect against losing the main drive. A folder under OneDrive
          or another sync service may copy these readable archives to that service.
        </p>
      </div>
      {protection.isPending ? <StatusRegion>Checking backup settings…</StatusRegion> : null}
      {error ? <Banner tone="error">{describeError(error)}</Banner> : null}
      {result ? (
        <>
          <label className="flex min-h-10 w-fit items-center gap-2 font-medium">
            <input
              className="size-4 accent-accent"
              type="checkbox"
              checked={result.enabled}
              disabled={busy}
              onChange={(event) =>
                action.mutate({
                  kind: 'settings',
                  settings: { enabled: event.currentTarget.checked },
                })
              }
            />
            <span>Back up saved manuscripts automatically</span>
          </label>
          <BackupFolder
            result={result}
            busy={busy}
            directory={directory}
            setEditedDirectory={setEditedDirectory}
            onAction={action.mutate}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              icon={<ShieldCheck size={16} />}
              disabled={busy || !result.manuscripts.length}
              loading={busy && action.variables.kind === 'backup'}
              onClick={() => action.mutate({ kind: 'backup' })}
            >
              Back up manuscripts now
            </Button>
            <StatusRegion className="text-muted">{status}</StatusRegion>
          </div>
          {result.error ? (
            <Banner tone="warning" title="External backup unavailable">
              {result.error}
            </Banner>
          ) : null}
          <ul
            aria-label="Manuscript backup status"
            className="divide-y divide-line rounded-[var(--radius-md)] border border-line empty:hidden"
          >
            {result.manuscripts.map((entry) => (
              <li key={entry.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 p-3">
                <strong className="wrap-anywhere">{entry.title}</strong>
                <span className="text-muted">
                  {protectionLabels[entry.state]}
                  {entry.lastSuccessfulAt
                    ? ' · Last backup ' + manuscriptDate(entry.lastSuccessfulAt)
                    : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <ManuscriptRecovery directory={result?.directory} busy={busy} />
    </section>
  );
}
