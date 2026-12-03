// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give people a path to recover from a reported failure.
 * Scope: Visible reference and opt-in GitHub issue draft.
 * Does NOT belong: Capturing request inputs or posting an issue automatically.
 */
import { useState, type ReactNode } from 'react';
import { describeError } from '@/api/client';
import { reportError, type ErrorReport } from '@/lib/errorReports';
import { Banner } from './Feedback';

export function RecoverableError({
  report,
  children,
  title = '',
  action,
}: Readonly<{ report: ErrorReport; children: ReactNode; title?: string; action?: ReactNode }>) {
  return (
    <Banner tone="error" title={title} action={action} report={report}>
      {children}
    </Banner>
  );
}

export function FailureBanner({
  error,
  title = '',
  action,
}: Readonly<{ error: unknown; title?: string; action?: ReactNode }>) {
  const [fallback] = useState(() => ({}));
  const failure = typeof error === 'object' && error !== null ? error : fallback;
  return (
    <RecoverableError report={reportError(failure, 'runtime')} title={title} action={action}>
      {describeError(failure)}
    </RecoverableError>
  );
}
