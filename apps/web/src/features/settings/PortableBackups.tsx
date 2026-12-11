// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Create and verify portable library backups in Settings on the host.
 * Scope: Two backup scopes, a contents summary, file download and restore into a separate folder.
 * Does NOT belong: Taking over the open library or exposing its secrets.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Download } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { api, describeError } from '@/api/client';
import type { components } from '@/api/schema.gen';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
import { FilePicker } from '@/components/ui/FilePicker';
import { LargeFileWarning } from '@/components/ui/LargeFileWarning';
import { formatBytes } from '@/lib/format';

const ROOT = '/api/recovery/archives';
const KEY = ['portable-backups'];
const CONTENT_NAMES: Record<string, string> = {
  'ltts.sqlite3': 'Documents and settings',
  voices: 'Voices and recordings',
  covers: 'Covers',
  media: 'Imported music and sounds',
  'included-books': 'Downloaded included books',
  exports: 'Audiobooks and work in progress',
};
type Backup = components['schemas']['ArchiveInfo'];
type Scope = NonNullable<Backup['scope']>;
type SavedBackupAction = { kind: 'verify' | 'restore-copy'; id: string };
type Action =
  { kind: 'create'; scope: Scope } | { kind: 'restore-upload'; file: File } | SavedBackupAction;

async function perform(action: Action) {
  if (action.kind === 'create') {
    await api(ROOT, { method: 'POST', json: { scope: action.scope } });
    return 'Backup created. Download the ZIP and keep it on another drive.';
  }
  if (action.kind === 'verify') {
    await api(ROOT + '/' + action.id + '/verify', { method: 'POST' });
    return 'Backup verified, including its database and file checksums.';
  }
  const result =
    action.kind === 'restore-upload'
      ? await api<{ directory: string }>(ROOT + '/restore-upload', {
          method: 'POST',
          body: action.file.slice(0, action.file.size, 'application/zip'),
        })
      : await api<{ directory: string }>(ROOT + '/' + action.id + '/restore-copy', {
          method: 'POST',
        });
  return 'Recovered library saved to ' + result.directory + '.';
}

function SavedBackups({
  backups,
  loaded,
  busy,
  onAction,
}: Readonly<{
  backups: readonly Backup[] | undefined;
  loaded: boolean;
  busy: boolean;
  onAction: (action: SavedBackupAction) => void;
}>) {
  if (!backups?.length)
    return loaded ? <p className="text-muted">No portable backups yet.</p> : null;

  return (
    <ul className="divide-y divide-line rounded-[var(--radius-md)] border border-line">
      {backups.map((backup) => (
        <li key={backup.id} className="grid gap-2 p-3">
          {backup.origin === 'pre-update' ? (
            <p className="font-medium">
              Automatic pre-update backup
              {backup.sourceVersion ? ` · TTSNative ${backup.sourceVersion}` : ''}
            </p>
          ) : null}
          <div className="font-medium">
            {backup.createdAt && backup.compatible
              ? `${new Date(backup.createdAt).toLocaleString()} · ${formatBytes(backup.size)} · Schema ${backup.schemaVersion}`
              : 'Backup needs a newer app or verification'}
          </div>
          {backup.compatible ? (
            <dl className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
              {Object.entries(backup.contents).map(([key, bytes]) => (
                <div key={key} className="flex flex-wrap gap-x-1.5">
                  <dt className="wrap-anywhere">{CONTENT_NAMES[key] ?? key}</dt>
                  <dd>{formatBytes(bytes)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={ROOT + '/' + backup.id + '/download'}
              download
              className={buttonClasses('secondary', 'sm')}
            >
              <Download size={15} aria-hidden="true" /> Download
            </a>
            <Button
              size="sm"
              disabled={busy || !backup.compatible}
              onClick={() => onAction({ kind: 'verify', id: backup.id })}
            >
              Verify backup
            </Button>
            <Button
              size="sm"
              disabled={busy || !backup.compatible}
              onClick={() => onAction({ kind: 'restore-copy', id: backup.id })}
            >
              Restore separate library
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function PortableBackups({ beforeUpdate }: Readonly<{ beforeUpdate: boolean }>) {
  const cache = useQueryClient();
  const [scope, setScope] = useState<Scope>(beforeUpdate ? 'complete' : 'essential');
  const [file, setFile] = useState<File>();
  const fileInput = useRef<HTMLInputElement>(null);
  const archive = file?.name.toLowerCase().endsWith('.zip') ? file : undefined;
  const backups = useQuery({
    queryKey: KEY,
    queryFn: () => api<Backup[]>(ROOT),
  });
  const action = useMutation({
    mutationFn: perform,
    onSuccess: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: KEY }),
        cache.invalidateQueries({ queryKey: ['storage'] }),
      ]),
  });
  const error = action.error ?? backups.error;
  let status = action.data;
  if (action.isPending) {
    status =
      action.variables.kind === 'restore-upload'
        ? 'Uploading and restoring the selected backup…'
        : 'Checking library files. This can take a while…';
  }
  return (
    <section aria-labelledby="portable-backup-heading" className="grid min-w-0 gap-4">
      <div>
        <h3 id="portable-backup-heading" className="font-semibold">
          Portable backups
        </h3>
        <p className="mt-1 max-w-prose text-muted">
          Save your library as a ZIP you can keep on a separate drive.
        </p>
      </div>
      {beforeUpdate ? (
        <Banner title="Before updating">
          Save open drafts and pause exports. Create a complete backup, select Verify backup, then
          use Download. Save the ZIP to a separate drive, or move it there from Downloads. Keep your
          Device preferences file beside the ZIP until you’ve checked your library in the updated
          app.{' '}
          <Link className="text-accent-text underline" to="/settings#about">
            Return to About &amp; updates
          </Link>
        </Banner>
      ) : null}
      <div className="grid gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Backup scope" className="min-w-44">
            {({ id }) => (
              <Select
                id={id}
                aria-describedby="portable-backup-scope-description"
                value={scope}
                disabled={action.isPending}
                onChange={(event) =>
                  setScope(event.target.value === 'complete' ? 'complete' : 'essential')
                }
              >
                <option value="essential">Essential library</option>
                <option value="complete">Complete with exports</option>
              </Select>
            )}
          </Field>
          <Button
            variant="primary"
            icon={<Archive size={16} aria-hidden="true" />}
            onClick={() => action.mutate({ kind: 'create', scope })}
            disabled={action.isPending}
            loading={action.isPending && action.variables?.kind === 'create'}
          >
            Create portable backup
          </Button>
        </div>
        <p id="portable-backup-scope-description" className="max-w-prose text-[13px] text-muted">
          Essential includes documents, manuscripts, revisions, comments, bookmarks, recordings,
          voices, covers, downloaded included books, and imported audio. Complete adds finished
          exports and saved progress on unfinished exports.
        </p>
        <details className="text-[13px] text-muted">
          <summary className="w-fit cursor-pointer font-medium text-text">
            Backup privacy and exclusions
          </summary>
          <p className="mt-1 max-w-prose">
            Backups contain private material. Store them on an encrypted drive if possible. The ZIP
            keeps library settings. Save a separate Device preferences file for this app window or
            browser. Downloaded models and generated playback clips can be recreated. Keep pairing
            and integration credentials with their original device or set them up again after a
            restore.
          </p>
        </details>
      </div>
      <div className="grid min-w-0 gap-2 rounded-[var(--radius-md)] border border-line bg-surface-2 p-3">
        <h4 className="font-medium">Restore from ZIP</h4>
        <p id="portable-restore-hint" className="max-w-prose text-[13px] text-muted">
          Choose a TTSNative backup to restore a separate library in a new folder.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <FilePicker
            label="Choose backup ZIP"
            ref={fileInput}
            accept=".zip,application/zip"
            disabled={action.isPending}
            aria-describedby="portable-restore-hint portable-restore-error"
            aria-invalid={Boolean(file && !archive)}
            onChange={(event) => {
              action.reset();
              setFile(event.currentTarget.files?.[0]);
            }}
          />
          <Button
            className="h-auto min-h-10 max-w-full shrink py-2 whitespace-normal"
            disabled={!archive || action.isPending}
            loading={action.isPending && action.variables?.kind === 'restore-upload'}
            onClick={
              archive
                ? () =>
                    action.mutate(
                      { kind: 'restore-upload', file: archive },
                      {
                        onSuccess: () => {
                          setFile(undefined);
                          fileInput.current!.value = '';
                        },
                      },
                    )
                : undefined
            }
          >
            Restore ZIP as separate library
          </Button>
        </div>
        {file ? (
          <p className="wrap-anywhere text-muted">
            {file.name} · {formatBytes(file.size)}
          </p>
        ) : null}
        <LargeFileWarning bytes={archive?.size} />
        <div id="portable-restore-error">
          {file && !archive ? (
            <Banner tone="error" report={false}>
              Choose a .zip backup file.
            </Banner>
          ) : null}
        </div>
      </div>
      {error ? <Banner tone="error">{describeError(error)}</Banner> : null}
      <StatusRegion className="wrap-anywhere text-muted empty:sr-only">{status}</StatusRegion>
      <div className="grid gap-2">
        <h4 className="font-medium">Saved backups</h4>
        <SavedBackups
          backups={backups.data}
          loaded={backups.isSuccess}
          busy={action.isPending}
          onAction={action.mutate}
        />
      </div>
    </section>
  );
}
