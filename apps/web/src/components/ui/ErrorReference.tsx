// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Offer an explicit link to report an application error.
 * Scope: A stable visible ID and redacted GitHub issue draft for a displayed failure.
 * Does NOT belong: Collecting diagnostics or posting an issue.
 */
import { useEffect, useState } from 'react';
import { rememberErrorReference } from '@/api/errorJournal';
import {
  createErrorReport,
  isErrorReportId,
  issueDraft,
  reportError,
  type ErrorReport,
} from '@/lib/errorReports';

export function ErrorReference({ report }: Readonly<{ report?: ErrorReport | undefined }>) {
  const [fallback] = useState(createErrorReport);
  const failure = report && isErrorReportId(report.id) ? report : fallback;
  useEffect(() => {
    if (failure === fallback) reportError(fallback, fallback.source, fallback.code, fallback.id);
    rememberErrorReference(failure);
  }, [failure, fallback]);
  return (
    <div data-error-id={failure.id} className="mt-2 flex flex-wrap items-center gap-x-3 text-sm">
      <span>
        Error ID <code>{failure.id}</code>
      </span>
      <a
        className="inline-flex min-h-6 items-center rounded-sm underline focus-visible:outline-2 focus-visible:outline-accent"
        href={issueDraft(failure)}
        target="_blank"
        rel="noopener noreferrer"
      >
        Report on GitHub
      </a>
    </div>
  );
}
