// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the same redacted reference can be shared from local logs and an issue draft.
 * Scope: Correlation, deduplication and validated server references.
 * Does NOT belong: Posting reports to GitHub.
 */
import { expect, it, vi } from 'vitest';
import { issueDraft, reportError } from './errorReports';

it('correlates a supplied server ID, deduplicates the failure and omits private text', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const failure = new Error('Private paragraph or file path');
    const report = reportError(failure, 'http', 'http_400', 'TTS-1234567890abcdef');
    expect(reportError(failure, 'query')).toBe(report);
    expect(log).toHaveBeenCalledExactlyOnceWith('[TTSNative] Operation failed', report);
    expect(report.id).toBe('TTS-1234567890abcdef');
    const draft = new URL(issueDraft(report));
    expect(draft.pathname).toBe('/carsonmcrae/ttsnative/issues/new');
    expect(draft.searchParams.get('template')).toBe('bug_report.yml');
    expect(draft.searchParams.get('what')).toContain(report.id);
    expect(draft.searchParams.get('diagnostics')).toContain('Code: http_400');
    expect(draft.searchParams.get('version')).toBe('test');
    expect(draft.href).not.toContain(encodeURIComponent(failure.message));

    const invalid = reportError(undefined, 'runtime', 'unexpected', 'Private paragraph');
    expect(invalid.id).toMatch(/^TTS-[0-9a-f]{16}$/);
    expect(invalid.id).not.toBe(report.id);
  } finally {
    log.mockRestore();
  }
});
