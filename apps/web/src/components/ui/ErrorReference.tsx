// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Offer an explicit link to report an application error.
 * Scope: The blank bug form or a redacted issue draft with an existing error ID.
 * Does NOT belong: Collecting diagnostics or posting an issue.
 */
import { issueDraft, type ErrorReport } from '@/lib/errorReports';
import { HOMEPAGE } from '@/lib/provenance';

const BUG_FORM = `${HOMEPAGE}/issues/new?template=bug_report.yml`;

export function ErrorReference({ report }: Readonly<{ report?: ErrorReport | undefined }>) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm">
      {report ? (
        <span>
          Error ID <code>{report.id}</code>
        </span>
      ) : null}
      <a
        className="inline-flex min-h-6 items-center rounded-sm underline focus-visible:outline-2 focus-visible:outline-accent"
        href={report ? issueDraft(report) : BUG_FORM}
        target="_blank"
        rel="noopener noreferrer"
      >
        Report on GitHub
      </a>
    </div>
  );
}
