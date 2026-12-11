// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give an actionable landing screen when an OS share fails to import.
 * Scope: Static local guidance with no secrets, filenames or shared content in the URL.
 * Does NOT belong: Handling the shared file (public/sw.js).
 */
import { FileUp } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { buttonClasses } from '@/components/ui/Button';
import { Banner, EmptyState } from '@/components/ui/Feedback';

const EXPECTED_REFUSALS = new Set(['pair', 'disk', 'processing', 'file']);

function shareProblem(reason: string | null) {
  switch (reason) {
    case 'pair':
      return 'Pair this phone with the computer running TTSNative, then share the file again.';
    case 'disk':
      return 'The computer running TTSNative is low on disk space. Free up space and try again.';
    case 'processing':
      return 'This document exceeded a processing limit. Use Upload documents to see what needs to change.';
    case 'file':
      return 'Share one supported document. The file from this share could not be read.';
    default:
      return 'Keep TTSNative running on your computer and share one supported document, or use Upload documents to see the import error.';
  }
}

export default function ShareTargetPage() {
  const [query] = useSearchParams();
  const reason = query.get('reason');
  return (
    <EmptyState
      icon={<FileUp size={24} />}
      title="This shared document couldn’t be imported"
      actions={
        <Link to="/library" className={buttonClasses('primary')}>
          Go to the library
        </Link>
      }
    >
      <Banner tone="error" report={reason && EXPECTED_REFUSALS.has(reason) ? false : undefined}>
        {shareProblem(reason)}
      </Banner>
    </EmptyState>
  );
}
