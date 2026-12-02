// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give people a path to recover from a reported failure.
 * Scope: Visible reference and opt-in GitHub issue draft.
 * Does NOT belong: Capturing request inputs or posting an issue automatically.
 */
import type { ReactNode } from 'react';
import { describeError } from '@/api/client';
import { issueDraft, reportError, type ErrorReport } from '@/lib/errorReports';
import { Banner } from './Feedback';

export function ErrorReference({ report }: Readonly<{ report: ErrorReport }>) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
      <span>
        Error ID <code>{report.id}</code>
      </span>
      <a className="underline" href={issueDraft(report)} target="_blank" rel="noopener noreferrer">
        Report on GitHub
      </a>
    </div>
  );
}

export function RecoverableError({
  report,
  children,
  title = '',
}: Readonly<{ report: ErrorReport; children: ReactNode; title?: string }>) {
  return (
    <Banner tone="error" title={title}>
      {children}
      <ErrorReference report={report} />
    </Banner>
  );
}

export function FailureBanner({ error, title = '' }: Readonly<{ error: unknown; title?: string }>) {
  return (
    <RecoverableError report={reportError(error, 'runtime')} title={title}>
      {describeError(error)}
    </RecoverableError>
  );
}
