// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give local application failures a reference for support.
 * Scope: Console diagnostics and an explicit, redacted issue draft.
 * Does NOT belong: Automatic telemetry or storing user content.
 */
import { HOMEPAGE } from './provenance';
import { appVersion } from './version';

const SOURCES = ['http', 'query', 'mutation', 'page', 'runtime', 'dictation'] as const;
type Source = (typeof SOURCES)[number];
export type ErrorReport = Readonly<{ id: string; source: Source; code: string }>;
const reports = new WeakMap<object, ErrorReport>();

// Public diagnostics use application labels, never an error's message or an arbitrary API code.
const CODES: ReadonlySet<string> = new Set([
  'audio_asset_load',
  'audiobookshelf_upload_failed',
  'install_failed',
  'invalid_response',
  'local_language_unavailable',
  'local_unsupported',
  'microphone_busy',
  'microphone_denied',
  'microphone_device',
  'microphone_disconnected',
  'microphone_empty',
  'microphone_insecure',
  'microphone_list',
  'microphone_no-device',
  'microphone_start',
  'microphone_unknown',
  'microphone_unsupported',
  'music_playback_failed',
  'network_error',
  'playback_error',
  'playback_failed',
  'recognition_failed',
  'recognizer_start',
  'sfx_playback_failed',
  'transcription_failed',
  'uncaught_error',
  'unhandled_rejection',
  'unexpected',
  'update_check_failed',
  'voice_generation_stopped',
]);

export function isErrorReportId(value: unknown): value is string {
  return typeof value === 'string' && value.length === 20 && /^TTS-[0-9a-f]{16}$/.test(value);
}

function publicCode(source: Source, code: string): string {
  if (CODES.has(code)) return code;
  return source === 'http' &&
    typeof code === 'string' &&
    code.length === 8 &&
    /^http_[1-5][0-9]{2}$/.test(code)
    ? code
    : 'unexpected';
}

export function createErrorReport(
  source: Source = 'runtime',
  code = 'unexpected',
  reference?: string | null,
): ErrorReport {
  const id = isErrorReportId(reference)
    ? reference
    : 'TTS-' +
      Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
  const area = SOURCES.includes(source) ? source : 'runtime';
  return { id, source: area, code: publicCode(area, code) };
}

export function reportError(
  error: unknown,
  source: Source,
  code = 'unexpected',
  reference?: string | null,
): ErrorReport {
  const key = typeof error === 'object' && error !== null ? error : undefined;
  const existing = key && reports.get(key);
  if (existing) return existing;
  const report = createErrorReport(source, code, reference);
  if (key) reports.set(key, report);
  console.error('[TTSNative] Operation failed', report);
  return report;
}

export function issueDraft(report: ErrorReport): string {
  const { id, source, code } = createErrorReport(report.source, report.code, report.id);
  // Release versions and dev build numbers are enough to identify the UI without branch names.
  const version = /^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}(?:-dev\.[0-9]{1,8})?(?=$|[-+])/.exec(
    appVersion(),
  )?.[0];
  const query = new URLSearchParams({
    template: 'bug_report.yml',
    title: `Application error ${id}`,
    what: `Error ID: ${id}\n\nSteps to reproduce:\n\nExpected behavior:\n\nWhat happened:\n`,
    version: version ?? 'dev',
    diagnostics: `Error ID: ${id}\nArea: ${source}\nCode: ${code}`,
  });
  return `${HOMEPAGE}/issues/new?${query}`;
}
