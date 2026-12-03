// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Open a user-selected Windows document with the normal library importer.
 * Scope: Start one native streaming import and explain any large-file warning or failure.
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
import { desktop, isDesktop } from '@/lib/desktop';

export default function OpenDocumentPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const selection = useRef<Promise<{ sizeBytes: number }> | null>(null);
  const pending = useRef<Promise<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<number>();

  useEffect(() => {
    if (!isDesktop()) return;
    let visible = true;
    const selected = (selection.current ??= desktop.openDocumentInfo());
    void selected.then(
      ({ sizeBytes }) => {
        if (visible) setSize(sizeBytes);
      },
      () => undefined,
    );
    pending.current ??= selected.then(desktop.takeOpenDocument).then(({ id }) => {
      void queryClient.invalidateQueries({ queryKey: keys.documents });
      return id;
    });
    void pending.current.then(
      (id) => {
        if (visible) void navigate(`/read/${encodeURIComponent(id)}`, { replace: true });
      },
      (error_: unknown) => {
        if (visible) setError(typeof error_ === 'string' ? error_ : describeError(error_));
      },
    );
    return () => {
      visible = false;
    };
  }, [navigate, queryClient]);

  if (error || !isDesktop()) {
    return (
      <EmptyState
        icon={<FileUp size={24} />}
        title="This document couldn’t be opened"
        actions={
          <Link to="/library" className={buttonClasses('primary')}>
            Go to the library
          </Link>
        }
      >
        {error ? (
          <Banner tone="error">{error}</Banner>
        ) : (
          'Use Upload documents in the library to select a file from your browser.'
        )}
      </EmptyState>
    );
  }
  return (
    <StatusRegion label="Importing selected document">
      <LargeFileWarning bytes={size} />
      <Spinner size={24} />
    </StatusRegion>
  );
}
