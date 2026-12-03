// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Open a user-selected Windows document with the normal library importer.
 * Scope: Start one native import batch and explain any large-file warning or recovery.
 * Does NOT belong: Accepting filesystem paths from the web app or bypassing upload validation.
 */
import { FileUp } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { keys } from '@/api/queries';
import { buttonClasses } from '@/components/ui/Button';
import { Banner, EmptyState, StatusRegion } from '@/components/ui/Feedback';
import { LargeFileWarning } from '@/components/ui/LargeFileWarning';
import { Spinner } from '@/components/ui/Spinner';
import { desktop, isDesktop, type OpenDocumentsResult } from '@/lib/desktop';

const NO_SELECTION = 'No document was selected.';

function readerRoute(id: string) {
  return `/read/${encodeURIComponent(id)}`;
}

export default function OpenDocumentPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pending = useRef<Promise<OpenDocumentsResult> | null>(null);
  const updateProgress = useRef<((event: { sizeBytes: number }) => void) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<number>();
  const [interrupted, setInterrupted] = useState<OpenDocumentsResult | null>(null);

  useEffect(() => {
    if (!isDesktop()) return;
    let visible = true;
    updateProgress.current = ({ sizeBytes }) => setSize(sizeBytes);
    pending.current ??= desktop
      .importOpenDocuments((event) => updateProgress.current?.(event))
      .then((results) => {
        if (results.lastImportedId)
          void queryClient.invalidateQueries({ queryKey: keys.documents });
        return results;
      });
    void pending.current.then(
      (results) => {
        const { lastImportedId, failedFiles, overflowed } = results;
        if (!visible) return;
        if (failedFiles || overflowed) {
          setInterrupted(results);
        } else if (lastImportedId) {
          void navigate(readerRoute(lastImportedId), { replace: true });
        } else {
          setError(NO_SELECTION);
        }
      },
      (error_: unknown) => {
        if (visible) setError(typeof error_ === 'string' ? error_ : describeError(error_));
      },
    );
    return () => {
      visible = false;
      updateProgress.current = null;
    };
  }, [navigate, queryClient]);

  if (error || interrupted || !isDesktop()) {
    return (
      <EmptyState
        icon={<FileUp size={24} />}
        title={
          interrupted?.lastImportedId
            ? 'Some documents couldn’t be opened'
            : 'This document couldn’t be opened'
        }
        actions={
          <>
            {interrupted?.lastImportedId && (
              <Link
                to={readerRoute(interrupted.lastImportedId)}
                className={buttonClasses('primary')}
              >
                Open last imported document
              </Link>
            )}
            <Link to="/library" className={buttonClasses('primary')}>
              Go to the library
            </Link>
          </>
        }
      >
        {isDesktop() ? (
          <>
            {error && (
              <Banner tone="error" report={error === NO_SELECTION ? false : undefined}>
                {error}
              </Banner>
            )}
            {interrupted?.firstFailure && (
              <Banner tone="error">
                {interrupted.firstFailedFile && <strong>{interrupted.firstFailedFile} </strong>}
                {interrupted.firstFailure}
              </Banner>
            )}
            {interrupted && interrupted.failedFiles > 1 && (
              <p>
                {interrupted.failedFiles} selected files could not be imported. Open them again
                after fixing the problem.
              </p>
            )}
            {interrupted?.overflowed && (
              <Banner tone="warning">
                The open queue was full. Open the remaining files again from Windows.
              </Banner>
            )}
          </>
        ) : (
          'Use Upload documents in the library to select a file from your browser.'
        )}
      </EmptyState>
    );
  }
  return (
    <StatusRegion label="Importing selected documents">
      <LargeFileWarning bytes={size} />
      <Spinner size={24} />
    </StatusRegion>
  );
}
