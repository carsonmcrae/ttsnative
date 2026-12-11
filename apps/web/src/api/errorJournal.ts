// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep recently displayed references until the same-origin server logs them.
 * Scope: Bounded local recovery queue and best-effort delivery of opaque, allowlisted records.
 * Does NOT belong: Capturing issue contents or contacting GitHub.
 */
import { createErrorReport, isErrorReportId, type ErrorReport } from '@/lib/errorReports';
import { CLIENT_HEADER } from './client';

const LEGACY_KEY = 'ltts.pendingErrorReferences.v1';
const PREFIX = 'ltts.pendingErrorReference.v2.';
const LIMIT = 16;
const POST_TIMEOUT_MS = 10_000;
const seen = new WeakSet<ErrorReport>();
const volatile = new Map<string, PendingReference>();
const scheduled = new Set<string>();
let sending: string | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

type PendingReference = Readonly<{ report: ErrorReport; at: number }>;

function parse(raw: string | null): unknown {
  try {
    return JSON.parse(raw ?? 'null');
  } catch {
    return null;
  }
}

function safeReference(value: Partial<ErrorReport> | null | undefined): ErrorReport | undefined {
  if (!isErrorReportId(value?.id)) return undefined;
  return createErrorReport(value.source, value.code, value.id);
}

function legacyReports(): ErrorReport[] {
  const data = parse(localStorage.getItem(LEGACY_KEY));
  return Array.isArray(data)
    ? data
        .slice(-LIMIT)
        .map(safeReference)
        .filter((ref) => ref !== undefined)
    : [];
}

function storedReference(key: string): PendingReference | undefined {
  const entry = parse(localStorage.getItem(key)) as Partial<PendingReference> | null;
  const report = safeReference(entry?.report);
  if (report?.id !== key.slice(PREFIX.length)) return undefined;
  const at = entry?.at;
  return { report, at: typeof at === 'number' && Number.isFinite(at) ? at : 0 };
}

function pendingReferences(): PendingReference[] {
  const pending = new Map(volatile);
  try {
    for (const [index, report] of legacyReports().entries()) {
      if (!pending.has(report.id)) pending.set(report.id, { report, at: index - LIMIT });
    }
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(PREFIX)) continue;
      const entry = storedReference(key);
      if (entry) pending.set(entry.report.id, entry);
    }
  } catch {
    // Report delivery still works with the in-tab queue if browser storage is disabled.
  }
  return Array.from(pending.values()).sort(
    (a, b) => a.at - b.at || a.report.id.localeCompare(b.report.id),
  );
}

function forget(id: string): void {
  volatile.delete(id);
  scheduled.delete(id);
  try {
    localStorage.removeItem(PREFIX + id);
    const old = legacyReports();
    const remaining = old.filter((report) => report.id !== id);
    if (remaining.length === old.length) return;
    if (remaining.length) localStorage.setItem(LEGACY_KEY, JSON.stringify(remaining));
    else localStorage.removeItem(LEGACY_KEY);
  } catch {
    // A later app launch can resend a record when browser storage could not remove it.
  }
}

function retainRecent(): string[] {
  const pending = pendingReferences();
  const keep = pending.slice(-LIMIT);
  for (const { report } of pending.slice(0, -LIMIT)) forget(report.id);
  return keep.map(({ report }) => report.id);
}

function findPending(id: string): ErrorReport | undefined {
  try {
    return (
      storedReference(PREFIX + id)?.report ??
      volatile.get(id)?.report ??
      legacyReports().find((report) => report.id === id)
    );
  } catch {
    return volatile.get(id)?.report;
  }
}

async function deliver(report: ErrorReport): Promise<Response | undefined> {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), POST_TIMEOUT_MS);
  try {
    // Journal failures bypass API reporting and never change the app's connection state.
    return await fetch('/api/system/error-references', {
      method: 'POST',
      headers: { ...CLIENT_HEADER, 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      mode: 'same-origin',
      credentials: 'same-origin',
      redirect: 'error',
      keepalive: true,
      signal: abort.signal,
    });
  } catch {
    // Retry on reopening the app or when the regular API connection recovers.
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}

function deferDelivery(response: Response): void {
  scheduled.clear();
  const seconds = Number(response.headers.get('Retry-After'));
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  const delay = Math.min(600, Math.ceil(seconds)) * 1000;
  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    flushErrorReferences();
  }, delay);
}

async function sendScheduled(): Promise<void> {
  if (sending !== undefined || retryTimer !== undefined) return;
  try {
    for (const id of scheduled) {
      scheduled.delete(id);
      // Another tab may have acknowledged this record or cleared site data while it waited.
      const report = findPending(id);
      if (!report) continue;
      sending = id;
      const result = await deliver(report);
      if (result?.ok) forget(id);
      if (result?.status === 429) {
        deferDelivery(result);
        return;
      }
    }
  } finally {
    sending = undefined;
  }
}

export function rememberErrorReference(report: ErrorReport): void {
  if (seen.has(report)) return;
  seen.add(report);
  const safe = createErrorReport(report.source, report.code, report.id);
  if (sending === safe.id || scheduled.has(safe.id)) return;
  const entry = { report: safe, at: Date.now() };
  try {
    // Keep writes and acknowledgements per ID so tabs cannot overwrite unrelated reports.
    localStorage.setItem(PREFIX + safe.id, JSON.stringify(entry));
  } catch {
    volatile.set(safe.id, entry);
  }
  retainRecent();
  scheduled.add(safe.id);
  void sendScheduled();
}

export function flushErrorReferences(): void {
  for (const id of retainRecent()) scheduled.add(id);
  void sendScheduled();
}

export function forgetVolatileErrorReferences(): void {
  volatile.clear();
  scheduled.clear();
  clearTimeout(retryTimer);
  retryTimer = undefined;
}

export function handleErrorJournalStorageChange({
  key,
  storageArea,
}: Pick<StorageEvent, 'key' | 'storageArea'>): void {
  if (key !== null) return;
  try {
    if (storageArea === localStorage) forgetVolatileErrorReferences();
  } catch {
    // Some browsers deny access to the storage area altogether.
  }
}
