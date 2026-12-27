// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Inspect and recover a saved manuscript from a folder snapshot or a portable ZIP.
 * Scope: Recovery metadata, explicit confirmation, and links to the restored manuscript.
 * Does NOT belong: Archive validation or file-system access.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { describeError } from '@/api/client';
import {
  inspectManuscriptBackup,
  listManuscriptSnapshots,
  protectionKey,
  restoreManuscriptBackup,
  snapshotsKey,
  type ManuscriptSnapshot,
} from '@/api/manuscriptProtection';
import { Button } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { FilePicker } from '@/components/ui/FilePicker';
import { manuscriptDate, manuscriptKeys } from '@/features/manuscripts/manuscriptData';
import { formatBytes } from '@/lib/format';

type Recovery = { snapshot: ManuscriptSnapshot; source: string | File };

function SnapshotDetails({ snapshot }: Readonly<{ snapshot: ManuscriptSnapshot }>) {
  if (!snapshot.compatible)
    return <p className="text-muted">Damaged backup or unsupported format</p>;
  const { backedUpAt, chapterCount, revision, savedAt, wordCount } = snapshot;
  return (
    <div className="wrap-anywhere">
      <p className="font-medium">
        {snapshot.title}
        {snapshot.author ? ' · ' + snapshot.author : ''}
      </p>
      <p className="text-muted">
        Revision {revision} · {chapterCount} {chapterCount === 1 ? 'chapter' : 'chapters'} ·{' '}
        {wordCount?.toLocaleString()} words{snapshot.manual ? ' · Manual backup' : ''}
      </p>
      <p className="text-muted">
        {savedAt ? 'Saved ' + manuscriptDate(savedAt) : 'Save date unavailable'}
        {backedUpAt ? ' · Backed up ' + manuscriptDate(backedUpAt) : ''}
      </p>
    </div>
  );
}

function SnapshotList({
  directory,
  waiting,
  onSelect,
}: Readonly<{
  directory: string;
  waiting: boolean;
  onSelect: (snapshot: ManuscriptSnapshot) => void;
}>) {
  const listing = useQuery({
    queryKey: [...snapshotsKey, directory],
    queryFn: ({ signal }) => listManuscriptSnapshots(signal),
  });
  const snapshotBytes = listing.data?.reduce((size, entry) => size + (entry.bytes ?? 0), 0) ?? 0;
  return (
    <div id="manuscript-backup-history" className="space-y-2">
      {listing.isFetching ? <StatusRegion>Checking folder backups…</StatusRegion> : null}
      {listing.error ? <Banner tone="error">{describeError(listing.error)}</Banner> : null}
      {listing.data?.length === 0 ? (
        <p className="text-muted">No manuscript backups in this folder.</p>
      ) : null}
      {listing.data?.length ? (
        <>
          <p className="text-muted">
            {formatBytes(snapshotBytes)} in listed backups. To manage older manual backups, use Open
            backup folder and check the archive before removing it.
          </p>
          <ul className="divide-y divide-line rounded-[var(--radius-md)] border border-line">
            {listing.data.map((snapshot) => (
              <li
                key={snapshot.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3"
              >
                <SnapshotDetails snapshot={snapshot} />
                <Button
                  size="sm"
                  disabled={waiting || !snapshot.compatible}
                  onClick={() => onSelect(snapshot)}
                >
                  Review recovery
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function ArchiveStatus({
  file,
  archive,
  error,
}: Readonly<{ file: File | undefined; archive: File | undefined; error: unknown }>) {
  return (
    <>
      {' '}
      {file ? <p className="wrap-anywhere text-muted">{file.name}</p> : null}
      {file && !archive ? (
        <Banner tone="error" report={false}>
          Choose a manuscript backup ZIP.
        </Banner>
      ) : null}
      {error ? <Banner tone="error">{describeError(error)}</Banner> : null}
    </>
  );
}

export function ManuscriptRecovery({
  directory,
  busy,
}: Readonly<{
  directory?: string | null | undefined;
  busy: boolean;
}>) {
  const cache = useQueryClient();
  const [showHistory, setShowHistory] = useState(false);
  const [file, setFile] = useState<File>();
  const [selected, setSelected] = useState<Recovery>();
  const restored = useMutation({
    mutationFn: restoreManuscriptBackup,
    onSuccess: () => {
      setSelected(undefined);
      void cache.invalidateQueries({ queryKey: manuscriptKeys });
      void cache.invalidateQueries({ queryKey: protectionKey });
    },
  });
  const inspection = useMutation({
    mutationFn: inspectManuscriptBackup,
    onSuccess: (snapshot, source) => setSelected({ snapshot, source }),
  });
  const waiting = busy || restored.isPending || inspection.isPending;
  const archive = file?.name.toLowerCase().endsWith('.zip') ? file : undefined;

  return (
    <div className="grid gap-3 border-t border-line pt-4">
      <h4 className="font-medium">Recover a manuscript</h4>
      <p className="max-w-prose text-muted">
        Open an earlier revision as a separate manuscript and copy back any chapters you need. To
        recover from a previous folder or computer, choose its manuscript backup ZIP.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={!directory || busy}
          onClick={() => setShowHistory(!showHistory)}
          aria-expanded={showHistory}
          aria-controls="manuscript-backup-history"
        >
          {showHistory ? 'Hide folder backups' : 'Show folder backups'}
        </Button>
        <FilePicker
          label="Choose manuscript backup ZIP"
          accept=".zip,application/zip"
          disabled={waiting}
          aria-invalid={Boolean(file && !archive)}
          onChange={(event) => {
            inspection.reset();
            setFile(event.currentTarget.files?.[0]);
          }}
        />
        <Button
          disabled={!archive || waiting}
          loading={inspection.isPending}
          onClick={archive ? () => inspection.mutate(archive) : undefined}
        >
          Inspect manuscript ZIP
        </Button>
      </div>
      <ArchiveStatus file={file} archive={archive} error={inspection.error} />
      {showHistory && directory ? (
        <SnapshotList
          directory={directory}
          waiting={waiting}
          onSelect={(snapshot) => setSelected({ snapshot, source: snapshot.id })}
        />
      ) : null}
      {restored.data ? (
        <StatusRegion>
          Manuscript recovered.{' '}
          <Link className="text-accent-text underline" to={'/write/' + restored.data.id}>
            Open {restored.data.title}
          </Link>
        </StatusRegion>
      ) : null}
      {selected ? (
        <ConfirmDialog
          open
          onOpenChange={closeOnly(() => {
            if (restored.isPending) return;
            restored.reset();
            setSelected(undefined);
          })}
          title="Recover this manuscript?"
          description={
            <div className="grid gap-2">
              <SnapshotDetails snapshot={selected.snapshot} />
              <p>
                Recovery opens this revision as a separate manuscript if the original is already in
                Writing Desk.
              </p>
              {restored.error ? (
                <Banner tone="error">{describeError(restored.error)}</Banner>
              ) : null}
            </div>
          }
          confirmLabel="Recover manuscript"
          confirmDisabled={!selected.snapshot.compatible}
          destructive={false}
          busy={restored.isPending}
          onConfirm={() => restored.mutate(selected.source)}
        />
      ) : null}
    </div>
  );
}
