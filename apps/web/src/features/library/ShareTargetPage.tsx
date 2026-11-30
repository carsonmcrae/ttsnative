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
import { EmptyState } from '@/components/ui/Feedback';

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
      {reason === 'pair'
        ? 'Pair this phone with the computer running TTSNative, then share the file again.'
        : 'Keep TTSNative running on your computer and share one supported document of up to 25 MB, or use Upload documents.'}
    </EmptyState>
  );
}
