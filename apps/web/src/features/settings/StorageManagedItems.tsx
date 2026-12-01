// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Review and remove managed audio and backup copies from Storage.
 * Scope: Owned files, recent audio import events and links to their settings pages.
 * Does NOT belong: Uploading audio, restoring a library or deleting files directly.
 */
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { api, describeError } from '@/api/client';
import type { components } from '@/api/schema.gen';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { useImportedMedia } from '@/features/imported-media/queries';
import { formatBytes } from '@/lib/format';
import { archiveUrl, storageUrl, type StorageAction } from './StorageActions';

type Event = components['schemas']['AudioImportEvent'];
type Backup = components['schemas']['ArchiveInfo'];
type ActionProps = Readonly<{ request: (action: StorageAction) => void; busy: boolean }>;

function QueryNotice({
  query,
  label,
}: Readonly<{
  query: Pick<UseQueryResult, 'isPending' | 'isError' | 'error' | 'refetch'>;
  label: string;
}>) {
  if (query.isPending) return <StatusRegion>Loading {label}…</StatusRegion>;
  if (query.isError)
    return (
      <Banner tone="error" action={<Button onClick={() => void query.refetch()}>Retry</Button>}>
        {describeError(query.error)}
      </Banner>
    );
  return null;
}

function ManagedList({
  children,
  empty,
}: Readonly<{ children: readonly ReactNode[]; empty: string }>) {
  return children.length ? (
    <ul className="max-h-72 divide-y divide-line overflow-auto">{children}</ul>
  ) : (
    <p className="py-2 text-muted">{empty}</p>
  );
}

function Row({
  name,
  details,
  children,
}: Readonly<{ name: string; details: string; children?: ReactNode }>) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0">
        <span className="font-medium [overflow-wrap:anywhere]">{name}</span>
        <p className="text-xs text-muted">{details}</p>
      </div>
      {children}
    </li>
  );
}

function AudioImportLog() {
  const query = useQuery({
    queryKey: ['storage', 'audio-imports'],
    queryFn: ({ signal }) => api<Event[]>(storageUrl + '/audio-imports', { signal }),
  });
  return (
    <section className="grid gap-2 border-t border-line pt-3" aria-label="Audio import log">
      <h4 className="font-semibold">Audio import log</h4>
      <p className="text-xs text-muted">The last 50 successful imports and replacements.</p>
      <QueryNotice query={query} label="the import log" />
      {query.data ? (
        <ManagedList empty="No audio imports have been logged yet.">
          {query.data.map((entry, index) => (
            <Row
              key={`${entry.occurredAt}-${index}`}
              name={`${entry.kind === 'music' ? 'Music' : 'Sound effect'} ${entry.action}`}
              details={`${formatBytes(entry.sizeBytes)} · ${new Date(entry.occurredAt).toLocaleString()}`}
            />
          ))}
        </ManagedList>
      ) : null}
    </section>
  );
}

export function StorageMedia({ request, busy }: ActionProps) {
  const query = useImportedMedia();
  return (
    <>
      <QueryNotice query={query} label="audio imports" />
      {query.data ? (
        <ManagedList empty="No imported audio in this library.">
          {query.data.map((item) => (
            <Row
              key={item.id}
              name={item.name}
              details={`${item.kind === 'music' ? 'Background music' : 'Sound effect'} · ${formatBytes(item.sizeBytes)}`}
            >
              <Button
                size="sm"
                disabled={busy}
                aria-label={`Remove ${item.name}`}
                onClick={() => request({ kind: 'media', id: item.id, name: item.name })}
              >
                Remove
              </Button>
            </Row>
          ))}
        </ManagedList>
      ) : null}
      <AudioImportLog />
    </>
  );
}

const backupLabels = { essential: 'Essential library', complete: 'Complete library' } as const;

export function StorageBackupCopies({ request, busy }: ActionProps) {
  const query = useQuery({
    queryKey: ['portable-backups'],
    queryFn: ({ signal }) => api<Backup[]>(archiveUrl, { signal }),
  });
  return (
    <section className="grid gap-2" aria-label="Portable backup copies">
      <p className="text-muted">Delete local ZIP copies here to free space.</p>
      <Link className="w-fit text-accent-text underline" to="/settings#backup-recovery">
        Open Backup & recovery
      </Link>
      <QueryNotice query={query} label="portable backups" />
      {query.data ? (
        <ManagedList empty="No portable backup copies on this computer.">
          {query.data.map((item) => {
            const name = `${item.scope ? backupLabels[item.scope] : 'Portable backup'} · ${item.id.slice(0, 8)}`;
            const date = item.createdAt ? ` · ${new Date(item.createdAt).toLocaleString()}` : '';
            return (
              <Row key={item.id} name={name} details={formatBytes(item.size) + date}>
                <Button
                  size="sm"
                  disabled={busy}
                  aria-label={`Delete ${name}`}
                  onClick={() => request({ kind: 'backup', id: item.id, name })}
                >
                  Delete
                </Button>
              </Row>
            );
          })}
        </ManagedList>
      ) : null}
    </section>
  );
}
