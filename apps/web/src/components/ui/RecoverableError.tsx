// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give people a path to recover from a reported failure.
 * Scope: Visible reference and opt-in GitHub issue draft.
 * Does NOT belong: Capturing request inputs or posting an issue automatically.
 */
import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useMemo, type ReactNode } from 'react';
import { describeError } from '@/api/client';
import { reportError, type ErrorReport } from '@/lib/errorReports';
import { Button } from './Button';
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
  const client = useContext(QueryClientContext);
  // Reuse the exact active read. A failed write may have succeeded on the server.
  const query = client
    ?.getQueryCache()
    .findAll({ type: 'active', predicate: (item) => item.state.error === error })[0];
  const failure = useMemo(
    () => (typeof error === 'object' && error !== null ? error : {}),
    [error],
  );
  return (
    <RecoverableError
      report={reportError(failure, 'runtime')}
      title={title}
      action={
        action ??
        (query ? (
          <Button
            size="sm"
            onClick={() =>
              void client.refetchQueries({ queryKey: query.queryKey, exact: true, type: 'active' })
            }
          >
            Retry
          </Button>
        ) : null)
      }
    >
      {describeError(failure)}
    </RecoverableError>
  );
}

export function RetryFailure({ error, retry }: Readonly<{ error: unknown; retry: () => void }>) {
  return (
    <FailureBanner
      error={error}
      action={
        <Button size="sm" onClick={retry}>
          Retry
        </Button>
      }
    />
  );
}
