// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Manage availability and space for the included public-domain books.
 * Scope: Status on every device, changes on the host, and confirmed removal of downloaded originals.
 * Does NOT belong: Opening, crediting or deleting books from the user's library.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { FailureBanner } from '@/components/ui/RecoverableError';
import {
  useIncludedBooks,
  useRemoveBookDownloads,
  useUpdateIncludedBooks,
} from '@/api/catalogQueries';
import { describeError } from '@/api/client';
import type { IncludedBooksStatus } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Switch } from '@/components/ui/Field';
import { Section } from '@/components/ui/Layout';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { allBookDownloadsWarning } from '@/features/library/bookFiles';
import { formatBytes, pluralize } from '@/lib/format';
import { operationCallback } from '@/lib/operationSounds';

function BookControls({ books }: Readonly<{ books: IncludedBooksStatus }>) {
  const update = useUpdateIncludedBooks();
  const remove = useRemoveBookDownloads();
  const [confirm, setConfirm] = useState(false);
  const here = onThisComputer();
  const busy = update.isPending || remove.isPending;
  const error = update.error ?? remove.error;
  return (
    <div className="flex flex-col items-start gap-4">
      {here ? (
        <fieldset disabled={busy}>
          <Switch
            label="Show included books"
            checked={books.enabled}
            onCheckedChange={(enabled) => update.mutate({ enabled })}
          />
        </fieldset>
      ) : (
        <p className="text-sm text-muted">
          Manage included books on the computer running TTSNative.
        </p>
      )}
      {books.enabled ? null : (
        <p className="text-sm text-muted">
          Included books are turned off. Books you opened are still in your library.
        </p>
      )}
      {books.bundled ? (
        <p className="text-sm text-muted">
          This installation comes with the book files. They are available offline in Explore.
        </p>
      ) : (
        <p className="text-sm text-muted">
          Open a book in Explore to add it to your library. Books marked for download also save an
          EPUB in the download cache.
        </p>
      )}
      <div className="space-y-1 text-sm">
        <p>
          {pluralize(books.libraryCount, 'book')} in your library ·{' '}
          {formatBytes(books.libraryBytes)} in retained EPUB originals
        </p>
        <p>
          {pluralize(books.downloadedCount, 'cached download')} ·{' '}
          {formatBytes(books.downloadedBytes)} in removable EPUB files
        </p>
        {books.bundledCount > 0 ? (
          <p className="text-sm">
            {pluralize(books.bundledCount, 'EPUB')} included with this installation ·{' '}
            {formatBytes(books.bundledBytes)}
          </p>
        ) : null}
      </div>
      <p className="text-sm text-muted">
        See{' '}
        <Link to="/settings#storage" className="text-accent-text underline">
          Storage
        </Link>{' '}
        for extracted reading text, library data and generated narration across your library.
      </p>
      {here && books.libraryCount > 0 ? (
        <p className="text-sm text-muted">
          To remove a cached download or permanently remove a book, use its menu in{' '}
          <Link to="/library" className="text-accent-text underline">
            My library
          </Link>
          .
        </p>
      ) : null}
      {here && books.downloadedCount > 0 ? (
        <Button size="sm" onClick={() => setConfirm(true)} disabled={busy}>
          Remove book downloads
        </Button>
      ) : null}
      {error ? <FailureBanner error={error} /> : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Remove included book downloads?"
        description={allBookDownloadsWarning(books.downloadedBytes)}
        confirmLabel="Remove downloads"
        destructive={false}
        busy={remove.isPending}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: operationCallback('deleted'),
            onError: operationCallback('failed'),
            onSettled: () => setConfirm(false),
          })
        }
      />
    </div>
  );
}

export function IncludedBooksSection() {
  const books = useIncludedBooks();
  return (
    <Section
      id="included-books"
      title="Included books"
      description="Manage the public-domain collection available under Explore."
    >
      {books.isPending ? <StatusRegion>Loading included books settings…</StatusRegion> : null}
      {books.isError ? (
        <Banner
          tone="error"
          action={
            <Button size="sm" onClick={() => void books.refetch()}>
              Retry
            </Button>
          }
        >
          {describeError(books.error)}
        </Banner>
      ) : null}
      {books.data ? <BookControls books={books.data} /> : null}
    </Section>
  );
}
