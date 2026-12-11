// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Announce terminal results only for runs explicitly observed in the foreground.
 * Scope: A local start or resume, a newer result for that run, and dismissal on hiding the view.
 * Does NOT belong: Global job notifications or playing sounds for restored history.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { JobOut } from '@/api/types';
import { announceOperation } from '@/lib/operationSounds';

type ExportRun = Pick<JobOut, 'id' | 'status' | 'updatedAt'>;
type Intent = 'completion' | 'cancellation';

interface WatchedExport {
  accepted: ExportRun;
  prior: ExportRun | undefined;
  intent: Intent;
  listeners: AbortController;
}

function announceTerminalStatus(intent: Intent, status: ExportRun['status']): void {
  if (intent === 'cancellation') {
    if (status === 'canceled') announceOperation('canceled');
  } else if (status === 'succeeded') announceOperation('completed');
  else if (status === 'failed') announceOperation('failed');
}

export function useForegroundExportSound(job: ExportRun | undefined, observing: boolean) {
  const run = useRef<WatchedExport | null>(null);
  const stop = useCallback(() => {
    run.current?.listeners.abort();
    run.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  useEffect(() => {
    if (!observing || document.hidden) {
      stop();
      return;
    }
    const watched = run.current;
    if (!job || job.id !== watched?.accepted.id || job.updatedAt < watched.accepted.updatedAt)
      return;
    if (job.status === 'queued' || job.status === 'running') {
      watched.prior = undefined;
      return;
    }
    // The job API has second-level timestamps. A new run can finish in its starting second,
    // but a terminal snapshot left over from before a resume is still stale.
    if (job.status === watched.prior?.status && job.updatedAt === watched.prior.updatedAt) return;
    stop();
    announceTerminalStatus(watched.intent, job.status);
  }, [job, observing, stop]);

  return (accepted: ExportRun, intent: Intent = 'completion') => {
    stop();
    if (!observing || document.hidden) return;
    announceTerminalStatus(intent, accepted.status);
    if (accepted.status !== 'queued' && accepted.status !== 'running') return;
    const listeners = new AbortController();
    run.current = { accepted, intent, listeners, prior: job?.id === accepted.id ? job : undefined };
    window.addEventListener('pagehide', stop, { signal: listeners.signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) stop();
      },
      { signal: listeners.signal },
    );
  };
}
