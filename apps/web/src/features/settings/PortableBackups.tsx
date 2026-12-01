// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Create and verify portable library backups in Settings on the host.
 * Scope: Two backup scopes, a contents summary, file download and restore into a separate folder.
 * Does NOT belong: Taking over the open library or exposing its secrets.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useRef, useState } from 'react';
import { api, describeError } from '@/api/client';
import type { components } from '@/api/schema.gen';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Input, Select } from '@/components/ui/Field';
import { formatBytes } from '@/lib/format';

const ROOT = '/api/recovery/archives';
const KEY = ['portable-backups'];
const CONTENT_NAMES: Record<string, string> = {
  'ltts.sqlite3': 'Documents and settings',
  voices: 'Voices and recordings',
  covers: 'Covers',
  media: 'Imported music and sounds',
  exports: 'Audiobooks and work in progress',
};
type Backup = components['schemas']['ArchiveInfo'];
type Scope = NonNullable<Backup['scope']>;
type Action =
  | { kind: 'create'; scope: Scope }
  | { kind: 'restore-upload'; file: File }
  | { kind: 'verify' | 'restore-copy'; id: string };

async function perform(action: Action) {
  if (action.kind === 'create') {
    await api(ROOT, { method: 'POST', json: { scope: action.scope } });
    return 'Backup created. Use Download to save a copy to another drive.';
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

export function PortableBackups() {
  const cache = useQueryClient();
  const [scope, setScope] = useState<Scope>('essential');
  const [file, setFile] = useState<File>();
  const fileInput = useRef<HTMLInputElement>(null);
  const archive = file?.name.toLowerCase().endsWith('.zip') ? file : undefined;
  const backups = useQuery({
    queryKey: KEY,
    queryFn: () => api<Backup[]>(ROOT),
  });
  const action = useMutation({
    mutationFn: perform,
    onSuccess: () => cache.invalidateQueries({ queryKey: KEY }),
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
    <section aria-label="Portable backups" className="mt-4 grid gap-3 border-t border-line pt-4">
      <h4 className="font-semibold">Portable backups</h4>
      <p className="text-muted">
        Both scopes include the library, recordings, voices, covers and imported media. Complete
        also includes finished and unfinished audiobook exports. Restore into a new folder to
        inspect the copy.
      </p>
      <p className="text-muted">
        Backups contain private material. Store your download on an encrypted drive if possible.
        Downloaded models, generated clips, device settings and sign-in credentials are excluded.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Backup scope" className="min-w-40">
          {({ id }) => (
            <Select
              id={id}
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
          onClick={() => action.mutate({ kind: 'create', scope })}
          disabled={action.isPending}
          loading={action.isPending && action.variables?.kind === 'create'}
        >
          Create portable backup
        </Button>
      </div>
      <div className="grid gap-2">
        <Field
          label="Restore a portable ZIP"
          hint="Choose a TTSNative backup from this computer or another drive to restore a separate library."
          error={file && !archive ? 'Choose a .zip backup file.' : undefined}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              ref={fileInput}
              type="file"
              accept=".zip,application/zip"
              disabled={action.isPending}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              onChange={(event) => {
                action.reset();
                setFile(event.currentTarget.files?.[0]);
              }}
            />
          )}
        </Field>
        {file ? (
          <p className="text-sm break-all">
            {file.name} · {formatBytes(file.size)}
          </p>
        ) : null}
        <Button
          className="justify-self-start"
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
      {error ? <Banner tone="error">{describeError(error)}</Banner> : null}
      <StatusRegion className="text-muted">{status}</StatusRegion>
      {backups.data?.length ? (
        <ul className="divide-y divide-line">
          {backups.data.map((backup) => (
            <li key={backup.id} className="grid gap-2 py-3">
              <div className="font-medium">
                {backup.createdAt && backup.compatible
                  ? `${new Date(backup.createdAt).toLocaleString()} · ${formatBytes(backup.size)} · Schema ${backup.schemaVersion}`
                  : 'Backup needs a newer app or verification'}
              </div>
              {backup.compatible ? (
                <p className="text-muted">
                  {Object.entries(backup.contents)
                    .map(([key, bytes]) => `${CONTENT_NAMES[key] ?? key} ${formatBytes(bytes)}`)
                    .join(' · ')}
                </p>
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
                  disabled={action.isPending || !backup.compatible}
                  onClick={() => action.mutate({ kind: 'verify', id: backup.id })}
                >
                  Verify backup
                </Button>
                <Button
                  size="sm"
                  disabled={action.isPending || !backup.compatible}
                  onClick={() => action.mutate({ kind: 'restore-copy', id: backup.id })}
                >
                  Restore separate library
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
