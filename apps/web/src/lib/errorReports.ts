// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give local application failures a reference for support.
 * Scope: Console diagnostics and an explicit, redacted issue draft.
 * Does NOT belong: Automatic telemetry or storing user content.
 */
import { HOMEPAGE } from './provenance';
import { appVersion } from './version';

type Source = 'http' | 'query' | 'mutation' | 'page' | 'runtime' | 'dictation';
export type ErrorReport = Readonly<{ id: string; source: Source; code: string }>;
const reports = new WeakMap<object, ErrorReport>();

export function reportError(
  error: unknown,
  source: Source,
  code = 'unexpected',
  reference?: string | null,
): ErrorReport {
  const key = typeof error === 'object' && error !== null ? error : undefined;
  const existing = key && reports.get(key);
  if (existing) return existing;
  const id =
    reference && /^TTS-[0-9a-f]{16}$/.test(reference)
      ? reference
      : 'TTS-' +
        Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('');
  const report = { id, source, code };
  if (key) reports.set(key, report);
  console.error('[TTSNative] Operation failed', report);
  return report;
}

export function issueDraft(report: ErrorReport): string {
  const query = new URLSearchParams({
    template: 'bug_report.yml',
    title: `Application error ${report.id}`,
    what: `Error ID: ${report.id}\n\nSteps to reproduce:\n\nExpected behavior:\n\nWhat happened:\n`,
    version: appVersion(),
    diagnostics: `Error ID: ${report.id}\nArea: ${report.source}\nCode: ${report.code}`,
  });
  return `${HOMEPAGE}/issues/new?${query}`;
}
