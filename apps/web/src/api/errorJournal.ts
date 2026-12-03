// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep recently displayed references until the same-origin server logs them.
 * Scope: Bounded local recovery queue and best-effort delivery of opaque, allowlisted records.
 * Does NOT belong: Capturing issue contents or contacting GitHub.
 */
import { createErrorReport, isErrorReportId, type ErrorReport } from '@/lib/errorReports';
import { CLIENT_HEADER } from './client';

const KEY = 'ltts.pendingErrorReferences.v1';
const LIMIT = 16;
const seen = new WeakSet<ErrorReport>();
const writing = new Set<string>();

function loadPending(): ErrorReport[] {
  try {
    const records: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(records)) return [];
    return records.slice(-LIMIT).flatMap((entry: Partial<ErrorReport> | null) => {
      if (!isErrorReportId(entry?.id)) return [];
      return [createErrorReport(entry.source, entry.code, entry.id)];
    });
  } catch {
    return [];
  }
}

function storePending(entries: readonly ErrorReport[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries.slice(-LIMIT)));
  } catch {
    // A blocked or full browser store still allows best-effort delivery to the local server.
  }
}

async function deliver(report: ErrorReport): Promise<void> {
  if (writing.has(report.id)) return;
  writing.add(report.id);
  try {
    // Bypass the regular API error handler so failure to write this log can't report itself.
    const result = await fetch('/api/system/error-references', {
      method: 'POST',
      headers: { ...CLIENT_HEADER, 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      mode: 'same-origin',
      credentials: 'same-origin',
      redirect: 'error',
      keepalive: true,
    });
    if (result.ok) storePending(loadPending().filter((entry) => entry.id !== report.id));
  } catch {
    // Retry on reopening the app or when the regular API connection recovers.
  } finally {
    writing.delete(report.id);
  }
}

export function rememberErrorReference(report: ErrorReport): void {
  if (seen.has(report)) return;
  seen.add(report);
  const safe = createErrorReport(report.source, report.code, report.id);
  storePending([...loadPending().filter((entry) => entry.id !== safe.id), safe]);
  void deliver(safe);
}

export function flushErrorReferences(): void {
  for (const report of loadPending()) void deliver(report);
}
