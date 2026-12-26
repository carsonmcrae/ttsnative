// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep slow requests and otherwise unreported failures visible across pages.
 * Scope: Foreground reads and writes, with explicit retry of active reads only.
 * Does NOT belong: Replaying a write that may already have committed or collecting its inputs.
 */
import { useEffect, useState } from 'react';
import { useIsFetching, useIsMutating, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { StatusRegion } from '@/components/ui/Feedback';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { reportError, type ErrorReport } from '@/lib/errorReports';

function Activity({ writing }: Readonly<{ writing: boolean }>) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!seconds) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-2 z-[90] mx-auto flex w-fit items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 text-sm text-text shadow-raised">
      <LoaderCircle aria-hidden="true" size={16} className="motion-safe:animate-spin" />
      <StatusRegion>{writing ? 'Working…' : 'Loading…'}</StatusRegion>
      <span aria-hidden="true" className="tabular-nums">
        {seconds}s
      </span>
    </div>
  );
}

interface Failure {
  report: ErrorReport;
  retry?: () => void;
}

export function ActionFeedback() {
  const client = useQueryClient();
  const writing = useIsMutating() > 0;
  const reading =
    useIsFetching({ predicate: (q) => q.state.data === undefined && !q.meta?.quiet }) > 0;
  const [failure, setFailure] = useState<Failure>();
  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    function fallback(item: Failure) {
      // Allow the originating form or dialog to render its more specific error first.
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (!document.querySelector('[data-error-id="' + item.report.id + '"]')) setFailure(item);
      }, 250);
      timers.add(timer);
    }
    const reads = client.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error') return;
      const q = event.query;
      if (!q.isActive() || q.meta?.quiet || q.state.data !== undefined) return;
      const report = reportError(event.action.error, 'query');
      fallback({
        report,
        retry: () => {
          void client.refetchQueries({ queryKey: q.queryKey, exact: true, type: 'active' });
        },
      });
    });
    const writes = client.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') {
        fallback({ report: reportError(event.action.error, 'mutation') });
      }
    });
    return () => {
      reads();
      writes();
      timers.forEach(clearTimeout);
    };
  }, [client]);
  return (
    <>
      {writing || reading ? <Activity writing={writing} /> : null}
      {failure ? (
        <div
          role="alert"
          className="fixed inset-x-3 top-14 z-[90] mx-auto max-w-sm rounded-lg border border-line bg-panel p-3 text-sm text-text shadow-raised"
        >
          {failure.retry
            ? 'Couldn’t load data.'
            : 'The action didn’t finish as expected. Check whether it took effect before trying again.'}
          <ErrorReference report={failure.report} />
          <div className="mt-2 flex gap-2">
            {failure.retry ? (
              <Button
                size="sm"
                onClick={() => {
                  setFailure(undefined);
                  failure.retry?.();
                }}
              >
                Retry
              </Button>
            ) : null}
            <Button size="sm" onClick={() => setFailure(undefined)}>
              Dismiss
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
