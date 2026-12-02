// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Manage availability and space for the included public-domain books.
 * Scope: Status on every device, changes on the host, and confirmed removal of downloaded originals.
 * Does NOT belong: Opening, crediting or deleting books from the user's library.
 */
import { useState } from 'react';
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
import { formatBytes, pluralize } from '@/lib/format';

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
        <>
          <p className="text-sm text-muted">
            The first time you open an included book, TTSNative downloads its EPUB and adds a copy
            to your library.
          </p>
          <p className="text-sm">
            {pluralize(books.downloadedCount, 'download')} · {formatBytes(books.downloadedBytes)}
          </p>
          {here && books.downloadedCount > 0 ? (
            <Button size="sm" onClick={() => setConfirm(true)} disabled={busy}>
              Remove book downloads
            </Button>
          ) : null}
        </>
      )}
      {error ? <FailureBanner error={error} /> : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Remove included book downloads?"
        description="This frees the space used by downloaded book files. Books already in your library stay there. TTSNative can download an original again when needed."
        confirmLabel="Remove downloads"
        busy={remove.isPending}
        onConfirm={() => remove.mutate(undefined, { onSettled: () => setConfirm(false) })}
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
