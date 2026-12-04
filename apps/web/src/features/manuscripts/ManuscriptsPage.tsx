// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Open or start a manuscript in the writing desk.
 * Scope: Host-only route, draft shelf, create form, and loading an existing editor.
 * Does NOT belong: Editing chapters, audio playback, or the server’s local access policy.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, FilePenLine, Plus, Trash2 } from 'lucide-react';
import { lazy, type SubmitEvent, Suspense, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, describeError } from '@/api/client';
import { Button, buttonClasses, IconButton } from '@/components/ui/Button';
import { closeOnly, Dialog } from '@/components/ui/Dialog';
import { Banner, EmptyState, Skeleton } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { usePageTitle } from '@/components/ui/Layout';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { reportError } from '@/lib/errorReports';
import { DeleteManuscript } from './DeleteManuscript';
import {
  manuscriptKey,
  manuscriptKeys,
  manuscriptDate,
  TITLE_LIMIT,
  type Manuscript,
  type ManuscriptSummary,
} from './manuscriptData';

const ManuscriptEditor = lazy(() => import('./ManuscriptEditor'));

function NewManuscript({ onClose }: Readonly<{ onClose: () => void }>) {
  const [title, setTitle] = useState('');
  const navigate = useNavigate();
  const client = useQueryClient();
  const valid = title.trim().length > 0;
  const create = useMutation({
    mutationFn: () => api<Manuscript>('/api/manuscripts', { method: 'POST', json: { title } }),
    onSuccess: (item) => {
      client.setQueryData(manuscriptKey(item.id), item);
      void client.invalidateQueries({ queryKey: manuscriptKeys });
      void navigate('/write/' + item.id);
    },
  });
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (valid && !create.isPending) create.mutate();
  };
  const close = () => {
    if (!create.isPending) onClose();
  };
  return (
    <Dialog open title="New manuscript" onOpenChange={closeOnly(close)} size="sm">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Title">
          {({ id }) => (
            <Input
              id={id}
              value={title}
              maxLength={TITLE_LIMIT}
              required
              disabled={create.isPending}
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </Field>
        {create.isError ? <FailureBanner error={create.error} /> : null}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!valid} loading={create.isPending}>
            Create manuscript
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ManuscriptShelf() {
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<ManuscriptSummary | null>(null);
  const manuscripts = useQuery({
    queryKey: manuscriptKeys,
    queryFn: ({ signal }) => api<ManuscriptSummary[]>('/api/manuscripts', { signal }),
  });
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Writing desk</h1>
          <p className="mt-2 text-sm text-muted">
            Write in chapters, listen to a reading copy, or download the manuscript.
          </p>
        </div>
        <Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>
          New manuscript
        </Button>
      </header>
      {manuscripts.isPending ? <Skeleton className="h-32" /> : null}
      {manuscripts.isError ? (
        <FailureBanner
          error={manuscripts.error}
          action={<Button onClick={() => void manuscripts.refetch()}>Retry</Button>}
        />
      ) : null}
      {manuscripts.data?.length === 0 ? (
        <EmptyState
          className="rounded-[var(--radius-xl)] border border-line bg-surface"
          icon={<FilePenLine size={25} />}
          title="No manuscripts yet"
        >
          Start a manuscript to draft and arrange your chapters here.
        </EmptyState>
      ) : null}
      {manuscripts.data?.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {manuscripts.data.map((item) => (
            <li key={item.id} className="relative min-w-0">
              <Link
                to={'/write/' + item.id}
                className="flex min-h-24 items-start gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4 pr-14 hover:border-line-strong hover:bg-surface-2"
              >
                <BookOpen size={18} className="mt-1 shrink-0 text-accent-text" />
                <div className="min-w-0">
                  <h2 className="font-medium wrap-anywhere">{item.title}</h2>
                  {item.author ? (
                    <p className="text-sm wrap-anywhere text-muted">{item.author}</p>
                  ) : null}
                  <p className="mt-1 text-xs text-muted">
                    {item.chapterCount} {item.chapterCount === 1 ? 'chapter' : 'chapters'}
                    {' · '}
                    {item.wordCount.toLocaleString()} {item.wordCount === 1 ? 'word' : 'words'}
                    {' · '}Version {item.revision}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Last edited{' '}
                    <time dateTime={item.updatedAt}>{manuscriptDate(item.updatedAt)}</time>
                  </p>
                </div>
              </Link>
              <IconButton
                label={`Delete ${item.title}`}
                icon={<Trash2 size={16} />}
                className="absolute top-3 right-3"
                onClick={() => setDeleting(item)}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {creating ? <NewManuscript onClose={() => setCreating(false)} /> : null}
      {deleting ? <DeleteManuscript item={deleting} onClose={() => setDeleting(null)} /> : null}
    </>
  );
}

function ManuscriptRoute({ id }: Readonly<{ id: string }>) {
  const item = useQuery({
    queryKey: manuscriptKey(id),
    queryFn: ({ signal }) => api<Manuscript>('/api/manuscripts/' + id, { signal }),
  });
  if (item.data) {
    return (
      <Suspense fallback={<Skeleton className="mx-auto my-8 h-72 w-full max-w-5xl" />}>
        <ManuscriptEditor key={id} initial={item.data} />
      </Suspense>
    );
  }
  if (item.isPending) return <Skeleton className="mx-auto my-8 h-72 w-full max-w-5xl" />;
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">
      <Banner
        tone="error"
        title="Couldn’t open the manuscript"
        report={reportError(item.error, 'query')}
      >
        <p>{describeError(item.error)}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => void item.refetch()}>Retry</Button>
          <Link to="/write" className={buttonClasses('ghost')}>
            All manuscripts
          </Link>
        </div>
      </Banner>
    </div>
  );
}

export default function ManuscriptsPage() {
  usePageTitle('Writing desk');
  const { manuscriptId } = useParams();
  const local = onThisComputer();
  if (local && manuscriptId) return <ManuscriptRoute id={manuscriptId} />;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-8">
      {local ? (
        <ManuscriptShelf />
      ) : (
        <EmptyState icon={<FilePenLine size={25} />} title="Open the writing desk on your computer">
          Drafts are available on the computer running TTSNative.
        </EmptyState>
      )}
    </div>
  );
}
