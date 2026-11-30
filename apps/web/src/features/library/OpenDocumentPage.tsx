// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Open a user-selected Windows document with the normal library importer.
 * Scope: Consume one bounded desktop payload, import it once and show any failure.
 * Does NOT belong: Accepting filesystem paths from the web app or bypassing upload validation.
 */
import { FileUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { useUploadDocument } from '@/api/queries';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState, StatusRegion } from '@/components/ui/Feedback';
import { Spinner } from '@/components/ui/Spinner';
import { desktop, isDesktop } from '@/lib/desktop';

function readSelection(buffer: ArrayBuffer): File {
  const data = new Uint8Array(buffer);
  const separator = data.indexOf(0);
  if (separator < 1 || separator > 1024)
    throw new Error('The selected document could not be opened.');
  const name = new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, separator));
  return new File([data.subarray(separator + 1)], name);
}

export default function OpenDocumentPage() {
  const navigate = useNavigate();
  const { mutateAsync: upload } = useUploadDocument();
  const pending = useRef<Promise<string> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isDesktop()) return;
    let visible = true;
    pending.current ??= desktop
      .takeOpenDocument()
      .then(readSelection)
      .then(upload)
      .then((doc) => doc.id);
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
  }, [navigate, upload]);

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
        {error ?? 'Use Upload documents in the library to select a file from your browser.'}
      </EmptyState>
    );
  }
  return (
    <StatusRegion label="Importing selected document">
      <Spinner size={24} />
    </StatusRegion>
  );
}
