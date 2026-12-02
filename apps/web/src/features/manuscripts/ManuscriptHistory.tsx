// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Compare saved manuscript revisions and deliberately restore an older one.
 * Scope: Bounded chapter comparisons, version metadata, and an explicit restore confirmation.
 * Does NOT belong: Keeping past revisions or overwriting the user's current draft.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, describeError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
import {
  manuscriptDate,
  manuscriptRevisions,
  type Manuscript,
  type ManuscriptRevision,
} from './manuscriptData';

type Restore = (revision: number) => Promise<unknown>;
const endpoint = (id: string) => '/api/manuscripts/' + id + '/revisions';

function label(revision: ManuscriptRevision, current: number) {
  const suffix = revision.revision === current ? ' · Current' : '';
  return `Version ${revision.revision} · ${manuscriptDate(revision.savedAt)}${suffix}`;
}

function VersionSelect({
  title,
  value,
  revisions,
  current,
  onChange,
}: Readonly<{
  title: string;
  value: number;
  revisions: ManuscriptRevision[];
  current: number;
  onChange: (version: number) => void;
}>) {
  return (
    <Field label={title}>
      {({ id }) => (
        <Select
          id={id}
          value={value}
          onChange={(event) => onChange(Number(event.currentTarget.value))}
        >
          {revisions.map((entry) => (
            <option key={entry.revision} value={entry.revision}>
              {label(entry, current)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function changedRange(before: string, after: string) {
  let start = 0;
  const shared = Math.min(before.length, after.length);
  while (start < shared && before[start] === after[start]) start++;
  let trailing = 0;
  while (
    trailing < shared - start &&
    before[before.length - trailing - 1] === after[after.length - trailing - 1]
  )
    trailing++;
  return { start, trailing };
}

function ComparedText({
  version,
  title,
  text,
  change,
}: Readonly<{
  version: number;
  title: string | undefined;
  text: string;
  change: ReturnType<typeof changedRange>;
}>) {
  const end = text.length - change.trailing;
  return (
    <section className="min-w-0 rounded-lg border border-line p-3">
      <h3 className="text-sm font-medium">
        Version {version} · {title ?? 'Chapter absent'}
      </h3>
      <pre className="mt-2 max-h-64 overflow-auto font-mono text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap">
        {text.slice(0, change.start)}
        <mark className="rounded bg-accent-soft text-text">{text.slice(change.start, end)}</mark>
        {text.slice(end)}
      </pre>
    </section>
  );
}

function VersionComparison({
  before,
  after,
  selected,
  onSelect,
}: Readonly<{
  before: Manuscript;
  after: Manuscript;
  selected: string;
  onSelect: (id: string) => void;
}>) {
  const chapters = new Map(
    [...after.chapters, ...before.chapters].map((chapter) => [chapter.id, chapter]),
  );
  const activeId = chapters.has(selected) ? selected : after.chapters[0]!.id;
  const earlier = before.chapters.find((chapter) => chapter.id === activeId);
  const later = after.chapters.find((chapter) => chapter.id === activeId);
  const start = earlier?.text ?? '';
  const end = later?.text ?? '';
  const change = changedRange(start, end);
  return (
    <div className="flex flex-col gap-3">
      <Field label="Compare chapter">
        {({ id }) => (
          <Select
            id={id}
            value={activeId}
            onChange={(event) => onSelect(event.currentTarget.value)}
          >
            {[...chapters.values()].map((chapter) => (
              <option key={chapter.id} value={chapter.id}>
                {chapter.title}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <ComparedText
          version={before.revision}
          title={earlier?.title}
          text={start}
          change={change}
        />
        <ComparedText version={after.revision} title={later?.title} text={end} change={change} />
      </div>
    </div>
  );
}

export function ManuscriptHistory({
  current,
  canRestore,
  onClose,
  onRestore,
}: Readonly<{
  current: Manuscript;
  canRestore: boolean;
  onClose: () => void;
  onRestore: Restore;
}>) {
  const [earlier, setEarlier] = useState<number | undefined>();
  const [later, setLater] = useState(current.revision);
  const [chapter, setChapter] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<unknown>();
  const key = manuscriptRevisions(current.id);
  const path = endpoint(current.id);
  const versions = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api<ManuscriptRevision[]>(path, { signal }),
  });
  const revisions = versions.data ?? [];
  const left = earlier ?? revisions[1]?.revision ?? current.revision;
  const versionOptions = (revision: number) => ({
    queryKey: [...key, revision],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      api<Manuscript>(path + '/' + revision, { signal }),
    enabled: revisions.length > 0 && revision !== current.revision,
    staleTime: Infinity,
  });
  const a = useQuery(versionOptions(left));
  const b = useQuery(versionOptions(later));
  const before = left === current.revision ? current : a.data;
  const after = later === current.revision ? current : b.data;
  const error = versions.error ?? a.error ?? b.error ?? restoreError;
  const versionReady = revisions.length > 0;

  if (confirm) {
    return (
      <ConfirmDialog
        open
        onOpenChange={closeOnly(() => {
          if (!restoring) setConfirm(false);
        })}
        title={`Restore version ${left}?`}
        description="This saves a new current version and leaves the previous version in the history."
        confirmLabel="Restore version"
        busy={restoring}
        destructive={false}
        onConfirm={() => {
          setRestoring(true);
          setRestoreError(undefined);
          void onRestore(left)
            .then(onClose)
            .catch((failure: unknown) => {
              setRestoreError(failure);
              setConfirm(false);
            })
            .finally(() => setRestoring(false));
        }}
      />
    );
  }
  return (
    <Dialog
      open
      title="Version history"
      description="Compare any two saved versions of this manuscript."
      onOpenChange={closeOnly(onClose)}
      size="xl"
      footer={
        <Button
          disabled={!canRestore || !versionReady || !before || left === current.revision}
          onClick={() => setConfirm(true)}
        >
          Restore version {left}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {error ? <Banner tone="error">{describeError(error)}</Banner> : null}
        {versions.isPending ? <StatusRegion>Loading versions…</StatusRegion> : null}
        {versionReady ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <VersionSelect
                title="Earlier version"
                value={left}
                current={current.revision}
                revisions={revisions}
                onChange={setEarlier}
              />
              <VersionSelect
                title="Compare with"
                value={later}
                current={current.revision}
                revisions={revisions}
                onChange={setLater}
              />
            </div>
            {before && after ? (
              <VersionComparison
                before={before}
                after={after}
                selected={chapter}
                onSelect={setChapter}
              />
            ) : null}
            {!canRestore ? (
              <p className="text-sm text-muted">
                Save your current edits before restoring a version.
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
