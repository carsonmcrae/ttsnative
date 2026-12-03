// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Confirm changes to one or more cached EPUBs.
 * Scope: The files affected and the size of each operation, independent of library data.
 * Does NOT belong: Deleting library documents or hiding catalog titles.
 */
import { useState } from 'react';
import { useOpenWork, useRemoveBookDownloads } from '@/api/catalogQueries';
import type { BundledWork } from '@/api/types';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { formatBytes, pluralize } from '@/lib/format';
import { runOperationBatch } from '@/lib/operationSounds';

export type BookDownloadAction = 'remove-download' | 'download-again';

export function BookDownloadDialog({
  action,
  works,
  onClose,
}: Readonly<{
  action: BookDownloadAction;
  works: readonly BundledWork[];
  onClose: () => void;
}>) {
  const remove = useRemoveBookDownloads();
  const open = useOpenWork();
  const [remaining, setRemaining] = useState(works);
  const [busy, setBusy] = useState(false);
  const removing = action === 'remove-download';
  const count = remaining.length;
  const subject = count === 1 ? `“${remaining[0]?.title}”` : pluralize(count, 'included book');
  const bytes = remaining.reduce(
    (total, work) => total + (removing ? work.downloadedBytes : work.fileBytes),
    0,
  );
  const label = removing ? `Remove ${count === 1 ? 'download' : 'downloads'}` : 'Download again';
  const failure = remove.error ?? open.error;
  const confirm = async () => {
    setBusy(true);
    const unfinished = await runOperationBatch(
      remaining,
      async (work) => {
        if (removing) await remove.mutateAsync(work.workId);
        else await open.mutateAsync({ workId: work.workId, refreshDownload: true });
      },
      removing ? 'deleted' : 'completed',
    );
    if (unfinished.length === 0) onClose();
    else {
      setRemaining(unfinished);
      setBusy(false);
    }
  };
  return (
    <ConfirmDialog
      open
      onOpenChange={() => {
        if (!busy) onClose();
      }}
      title={`${label}?`}
      description={
        <>
          <p>
            {removing
              ? `Remove ${formatBytes(bytes)} of cached EPUB files for ${subject}. You can download the same edition again.`
              : `Download ${formatBytes(bytes)} of EPUB files for ${subject}.`}{' '}
            Your library copy, reading progress, bookmarks, edits and organization stay in place.
          </p>
          {failure ? <FailureBanner error={failure} /> : null}
        </>
      }
      confirmLabel={label}
      destructive={false}
      busy={busy}
      onConfirm={() => void confirm()}
    />
  );
}
