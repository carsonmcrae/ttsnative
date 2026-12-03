// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify how the Windows startup page presents a failed server launch.
 * Scope: Local error details, a redacted GitHub draft, and the native retry action.
 * Does NOT belong: Running Tauri or starting its server.
 */
import { readFileSync } from 'node:fs';
import { URL as FileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { fireEvent, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const markup = readFileSync(
  new FileURL('../../../desktop/splash/index.html', import.meta.url),
  'utf8',
);
const script = readFileSync(
  new FileURL('../../../desktop/splash/splash.js', import.meta.url),
  'utf8',
);

it('keeps private startup details local and gives each failed attempt a stable draft ID', async () => {
  vi.useFakeTimers();
  const failure = {
    state: 'failed',
    message: 'Could not open this local library.',
    detail: 'Private path: C:/Users/Book Owner/novel.sqlite3',
  };
  const invoke = vi.fn(async (command: string) =>
    command === 'backend_status' ? failure : undefined,
  );
  const log = vi.fn();
  document.body.innerHTML = new DOMParser().parseFromString(markup, 'text/html').body.innerHTML;
  try {
    runInNewContext(script, {
      window: { __TAURI__: { core: { invoke }, window: { getCurrentWindow: () => ({}) } } },
      document,
      crypto,
      URLSearchParams,
      console: { error: log },
      setTimeout,
    });
    await vi.advanceTimersByTimeAsync(0);
    const recovery = within(screen.getByRole('region', { name: "TTSNative couldn't start" }));
    const retry = recovery.getByRole('button', { name: 'Try again' });
    const report = recovery.getByRole<HTMLAnchorElement>('link', { name: 'Report on GitHub' });
    const id = document.getElementById('failure-id')!.textContent;
    const draft = new URL(report.href);
    expect(retry).toHaveFocus();
    expect(recovery.getByText(failure.message)).toBeInTheDocument();
    expect(recovery.getByText(failure.detail)).toBeInTheDocument();
    expect(id).toMatch(/^TTS-[0-9a-f]{16}$/u);
    expect(draft.origin + draft.pathname).toBe(
      'https://github.com/carsonmcrae/ttsnative/issues/new',
    );
    expect(draft.searchParams.get('template')).toBe('bug_report.yml');
    expect(draft.searchParams.get('title')).toBe('Application error ' + id);
    expect(draft.searchParams.get('diagnostics')).toBe(
      'Error ID: ' + id + '\nArea: Windows startup\nCode: backend_start_failed',
    );
    expect(decodeURIComponent(draft.href)).not.toContain('novel.sqlite3');
    expect(decodeURIComponent(draft.href)).not.toContain(failure.message);
    expect(report).toHaveAttribute('rel', 'noopener noreferrer');
    expect(log).toHaveBeenCalledWith('[TTSNative] Operation failed', {
      id,
      code: 'backend_start_failed',
    });

    await vi.advanceTimersByTimeAsync(1000);
    expect(report.href).toBe(draft.href);
    fireEvent.click(retry);
    expect(invoke).toHaveBeenCalledWith('backend_retry');
    expect(retry).not.toBeVisible();
    await vi.advanceTimersByTimeAsync(400);
    expect(retry).toHaveFocus();
    expect(document.getElementById('failure-id')!.textContent).not.toBe(id);
  } finally {
    document.body.innerHTML = '';
    vi.useRealTimers();
  }
});
