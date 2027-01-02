// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the same redacted reference can be shared from local logs and an issue draft.
 * Scope: Correlation, deduplication and validated server references.
 * Does NOT belong: Posting reports to GitHub.
 */
import { expect, it, vi } from 'vitest';
import { issueDraft, reportError, type ErrorReport } from './errorReports';

it('correlates a supplied server ID, deduplicates the failure and omits private text', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('__APP_VERSION__', '2.6.0');
  try {
    const failure = new Error('Private paragraph or file path');
    const report = reportError(failure, 'http', 'http_400', 'TTS-1234567890abcdef');
    expect(reportError(failure, 'query')).toBe(report);
    expect(log).toHaveBeenCalledExactlyOnceWith('[TTSNative] Operation failed', report);
    expect(report.id).toBe('TTS-1234567890abcdef');
    const draft = new URL(issueDraft(report));
    expect(draft.pathname).toBe('/carsonmcrae/ttsnative/issues/new');
    expect(draft.searchParams.get('template')).toBe('bug_report.yml');
    expect(draft.searchParams.has('what')).toBe(false);
    expect(draft.searchParams.get('diagnostics')).toContain(report.id);
    expect(draft.searchParams.get('diagnostics')).toContain('Code: http_400');
    expect(draft.searchParams.get('version')).toBe('2.6.0');
    expect(draft.href).not.toContain(encodeURIComponent(failure.message));

    const invalid = reportError(undefined, 'runtime', 'unexpected', 'Private paragraph');
    expect(invalid.id).toMatch(/^TTS-[0-9a-f]{16}$/);
    expect(invalid.id).not.toBe(report.id);
  } finally {
    log.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('limits report fields again at the GitHub draft boundary', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const address = 'https://private.example/recording.wav?token=fixture';
  const arbitraryCode = 'private_slug_0123456789';
  const branch = 'private-document-title';
  vi.stubGlobal('__APP_VERSION__', `2.6.0-dev.17+${branch}.deadbeef.dirty`);
  try {
    const report = reportError(new Error(address), 'http', arbitraryCode, address);
    expect(report).toMatchObject({ source: 'http', code: 'unexpected' });
    expect(report.id).toMatch(/^TTS-[0-9a-f]{16}$/);

    // Simulate a report supplied by a different caller instead of the safe factory.
    const draft = new URL(
      issueDraft({ id: address, source: address as ErrorReport['source'], code: arbitraryCode }),
    );
    expect([...draft.searchParams.keys()]).toEqual(['template', 'title', 'version', 'diagnostics']);
    expect(draft.searchParams.get('diagnostics')).toMatch(
      /^Error ID: TTS-[0-9a-f]{16}\nArea: runtime\nCode: unexpected$/,
    );
    expect(draft.searchParams.get('version')).toBe('2.6.0-dev.17');
    const values = [...draft.searchParams.values()].join('\n');
    for (const privateText of [address, arbitraryCode, branch]) {
      expect(values).not.toContain(privateText);
    }
  } finally {
    log.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('keeps known local codes and accepts only exact server IDs and status code labels', () => {
  const id = 'TTS-1234567890abcdef';
  const draft = (source: ErrorReport['source'], code: string, reference = id) =>
    new URL(issueDraft({ source, code, id: reference })).searchParams.get('diagnostics');
  expect(draft('dictation', 'microphone_denied')).toContain('Code: microphone_denied');
  expect(draft('runtime', 'http_503')).toContain('Code: unexpected');
  expect(draft('http', 'http_900')).toContain('Code: unexpected');
  expect(draft('http', 'http_503', id + '\n')).not.toContain(id);
});
