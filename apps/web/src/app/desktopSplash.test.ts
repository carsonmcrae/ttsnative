// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify how the desktop startup page handles stalled or failed server launches.
 * Scope: Bounded native calls, usable recovery controls, and a redacted GitHub draft.
 * Does NOT belong: Running Tauri or starting its server.
 */
import { readFileSync } from 'node:fs';
import { URL as FileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const markup = readFileSync(
  new FileURL('../../../desktop/splash/index.html', import.meta.url),
  'utf8',
);
const script = readFileSync(
  new FileURL('../../../desktop/splash/splash.js', import.meta.url),
  'utf8',
);

const nativeFailure = {
  state: 'failed',
  attempt: 1,
  message: 'Could not open this local library.',
  detail: 'Private path: C:/Users/Synthetic Owner/novel.sqlite3',
  errorId: 'TTS-0123456789abcdef',
};

type Respond = (command: string) => unknown;

function startSplash(respond?: Respond, mac = false) {
  const invoke = vi.fn(async (command: string, _args: unknown) => respond?.(command));
  const log = vi.fn();
  const fetch = vi.fn(() => Promise.reject(new Error('GitHub is offline')));
  runInNewContext(script, {
    window: {
      __TTSNATIVE_MAC_PREVIEW__: mac,
      __TAURI__: respond
        ? { core: { invoke }, window: { getCurrentWindow: () => ({}) } }
        : undefined,
      fetch,
    },
    document,
    crypto,
    URLSearchParams,
    console: { error: log },
    fetch,
    Date,
    setTimeout,
    clearTimeout,
  });
  return { invoke, log, fetch };
}

function recovery() {
  const panel = within(screen.getByRole('region', { name: "TTSNative couldn't start" }));
  return {
    panel,
    retry: panel.getByRole('button', { name: 'Try again' }),
    logs: panel.getByRole('button', { name: 'Open log folder' }),
    quit: panel.getByRole('button', { name: 'Quit' }),
    report: panel.getByRole<HTMLAnchorElement>('link', { name: 'Report on GitHub' }),
  };
}

function expectUsableRecovery(errorCode: string, persistedErrorId?: string) {
  const { retry, logs, quit, report } = recovery();
  const id = document.getElementById('failure-id')!.textContent;
  const draft = new URL(report.href);
  expect(retry).toBeEnabled();
  expect(retry).toHaveFocus();
  expect(logs).toBeEnabled();
  expect(quit).toBeEnabled();
  expect(document.getElementById('spinner')).not.toBeVisible();
  expect(id).toMatch(/^TTS-[0-9a-f]{16}$/u);
  if (persistedErrorId) expect(id).toBe(persistedErrorId);
  expect(draft.searchParams.get('title')).toBe('Application error ' + id);
  expect(draft.searchParams.get('diagnostics')).toBe(
    'Error ID: ' + id + '\nArea: Windows startup\nCode: ' + errorCode,
  );
  return { id, draft };
}

function pending<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((onResolve) => {
    resolve = onResolve;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = new DOMParser().parseFromString(markup, 'text/html').body.innerHTML;
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

it('keeps Mac startup guidance and diagnostics local to the preview', async () => {
  let checking = true;
  startSplash((command) => {
    if (command === 'backend_status') return checking ? { state: 'starting' } : nativeFailure;
    if (command === 'app_quit') throw new Error('No response');
  }, true);
  await vi.advanceTimersByTimeAsync(21_000);
  expect(screen.getByText(/your Mac checks/)).toBeVisible();
  expect(document.querySelector('.titlebar')).toBeNull();
  checking = false;
  await vi.advanceTimersByTimeAsync(500);
  const { report, retry, quit } = recovery();
  expect(retry).toBeEnabled();
  expect(screen.getByText(/rebuild the macOS preview/)).toBeVisible();
  expect(new URL(report.href).searchParams.get('diagnostics')).toBe(
    'Error ID: ' +
      nativeFailure.errorId +
      '\nArea: macOS preview startup\nCode: backend_start_failed',
  );
  fireEvent.click(quit);
  await vi.advanceTimersByTimeAsync(0);
  expect(screen.getByText('Use Command-Q to quit TTSNative.')).toBeVisible();
});

it('keeps the native error reference while adding a redacted version when it becomes available', async () => {
  const version = pending<string>();
  const { invoke, fetch } = startSplash((command) =>
    command === 'backend_status' ? nativeFailure : version.promise,
  );
  await vi.advanceTimersByTimeAsync(0);
  const { id, draft } = expectUsableRecovery('backend_start_failed', nativeFailure.errorId);
  const { panel, report } = recovery();
  expect(panel.getByText(nativeFailure.message)).toBeInTheDocument();
  expect(panel.getByText(nativeFailure.detail)).toBeInTheDocument();
  expect(draft.origin + draft.pathname).toBe('https://github.com/carsonmcrae/ttsnative/issues/new');
  expect(draft.searchParams.get('template')).toBe('bug_report.yml');
  expect(draft.searchParams.has('what')).toBe(false);
  expect(draft.searchParams.get('diagnostics')).toContain('Error ID: ' + id);
  expect(report).toHaveAttribute('target', '_blank');
  expect(report).toHaveAttribute('rel', 'noopener noreferrer');
  expect(decodeURIComponent(draft.href)).not.toContain('novel.sqlite3');
  expect(decodeURIComponent(draft.href)).not.toContain(nativeFailure.message);
  expect(draft.searchParams.has('version')).toBe(false);

  version.resolve('2.5.0-dev.120+private-synthetic-branch.aabbcc');
  await vi.advanceTimersByTimeAsync(1_000);
  const updated = expectUsableRecovery('backend_start_failed', nativeFailure.errorId);
  expect(updated.draft.searchParams.get('version')).toBe('2.5.0-dev.120');
  expect(updated.draft.href).not.toContain('private-synthetic-branch');
  expect(invoke.mock.calls.map(([command]) => command)).toEqual([
    'backend_status',
    'plugin:app|version',
  ]);
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps logs and Quit available and submits only one restart while Try again is pending', async () => {
  const command = pending<void>();
  let attempt = nativeFailure;
  const { invoke, fetch } = startSplash((action) => {
    if (action === 'backend_status') return attempt;
    if (action === 'backend_retry') return command.promise;
  });
  await vi.advanceTimersByTimeAsync(0);
  const { retry, logs, quit, report } = recovery();
  fireEvent.click(retry);
  fireEvent.click(retry);
  expect(retry).toBeDisabled();
  expect(logs).toBeEnabled();
  expect(quit).toBeEnabled();
  expect(report).toBeVisible();
  expect(invoke.mock.calls.filter(([action]) => action === 'backend_retry')).toHaveLength(1);

  attempt = { ...nativeFailure, errorId: 'TTS-fedcba9876543210' };
  command.resolve();
  await vi.advanceTimersByTimeAsync(0);
  expectUsableRecovery('backend_start_failed', attempt.errorId);
  expect(fetch).not.toHaveBeenCalled();
});

it('restores local recovery if restart, reporting, opening logs, or quitting fails', async () => {
  const { invoke, log, fetch } = startSplash((command) => {
    if (command === 'backend_status') return nativeFailure;
    throw new Error('Private synthetic exception with token and local path');
  });
  await vi.advanceTimersByTimeAsync(0);
  fireEvent.click(recovery().retry);
  await vi.advanceTimersByTimeAsync(0);
  const { id, draft } = expectUsableRecovery('backend_retry_failed');
  expect(id).not.toBe(nativeFailure.errorId);
  expect(screen.getByText("TTSNative couldn't restart the reading engine.")).toBeVisible();
  expect(invoke).toHaveBeenCalledWith('startup_error_report', {
    errorId: id,
    code: 'backend_retry_failed',
  });
  expect(log).toHaveBeenCalledWith('[TTSNative] Could not save the startup error locally', {
    id,
    code: 'backend_retry_failed',
  });
  expect(decodeURIComponent(draft.href)).not.toContain('Private synthetic exception');
  fireEvent.click(recovery().logs);
  await vi.advanceTimersByTimeAsync(0);
  expect(invoke).toHaveBeenCalledWith('open_folder', { which: 'logs' });
  expect(screen.getByText("TTSNative couldn't open the log folder.")).toBeVisible();
  fireEvent.click(recovery().quit);
  await vi.advanceTimersByTimeAsync(0);
  expect(screen.getByText('Use Alt+F4 to quit TTSNative.')).toBeVisible();
  expect(recovery().retry).toBeEnabled();
  expect(fetch).not.toHaveBeenCalled();
});

it('returns recovery after a stalled restart and ignores its eventual acknowledgement', async () => {
  const command = pending<void>();
  const { invoke } = startSplash((action) => {
    if (action === 'backend_status') return nativeFailure;
    if (action === 'backend_retry') return command.promise;
  });
  await vi.advanceTimersByTimeAsync(0);
  fireEvent.click(recovery().retry);
  await vi.advanceTimersByTimeAsync(10_000);
  const { id } = expectUsableRecovery('backend_retry_failed');
  command.resolve();
  await vi.advanceTimersByTimeAsync(1_000);
  expectUsableRecovery('backend_retry_failed', id ?? undefined);
  expect(invoke.mock.calls.filter(([action]) => action === 'backend_status')).toHaveLength(1);
});

it('keeps newer recovery in control if a second Retry happens before the first command settles', async () => {
  const previous = pending<void>();
  const retryCommands = [previous.promise, Promise.resolve()];
  let status = nativeFailure;
  const { invoke } = startSplash((command) => {
    if (command === 'backend_status') return status;
    if (command === 'backend_retry') return retryCommands.shift();
  });
  await vi.advanceTimersByTimeAsync(0);
  fireEvent.click(recovery().retry);
  await vi.advanceTimersByTimeAsync(10_000);
  expectUsableRecovery('backend_retry_failed');

  status = { ...nativeFailure, attempt: 2, errorId: 'TTS-fedcba9876543210' };
  fireEvent.click(recovery().retry);
  await vi.advanceTimersByTimeAsync(0);
  expectUsableRecovery('backend_start_failed', status.errorId);
  expect(invoke.mock.calls.filter(([command]) => command === 'backend_retry')).toEqual([
    ['backend_retry', { observedAttempt: 1, replaceReady: false }],
    ['backend_retry', { observedAttempt: 1, replaceReady: false }],
  ]);
  expect(invoke.mock.calls.filter(([command]) => command === 'backend_status')).toHaveLength(2);

  previous.resolve();
  await vi.advanceTimersByTimeAsync(20_000);
  expectUsableRecovery('backend_start_failed', status.errorId);
  expect(invoke.mock.calls.filter(([command]) => command === 'backend_status')).toHaveLength(2);
});

it.each(['rejected', 'stalled', 'invalid'])(
  'restores recovery when a status call is %s',
  async (mode) => {
    const command = pending<unknown>();
    const { invoke } = startSplash((action) => {
      if (action !== 'backend_status') return undefined;
      if (mode === 'rejected') throw new Error('Private IPC exception');
      return mode === 'invalid' ? null : command.promise;
    });
    await vi.advanceTimersByTimeAsync(10_000);
    const { id } = expectUsableRecovery('backend_status_unavailable');
    expect(invoke).toHaveBeenCalledWith('startup_error_report', {
      errorId: id,
      code: 'backend_status_unavailable',
    });
    command.resolve({ state: 'ready' });
    await vi.advanceTimersByTimeAsync(30_000);
    expectUsableRecovery('backend_status_unavailable', id ?? undefined);
  },
);

it('presents recovery when the native bridge is unavailable', async () => {
  startSplash();
  await vi.advanceTimersByTimeAsync(0);
  expectUsableRecovery('backend_status_unavailable');
});

it('stops waiting after a bounded startup period if the engine never becomes ready', async () => {
  const { invoke } = startSplash((action) =>
    action === 'backend_status' ? { state: 'starting' } : undefined,
  );
  await vi.advanceTimersByTimeAsync(21_000);
  expect(screen.getByText(/Still starting…/u)).toBeVisible();
  await vi.advanceTimersByTimeAsync(189_000);
  expectUsableRecovery('backend_start_timeout');
  const calls = invoke.mock.calls.length;
  await vi.advanceTimersByTimeAsync(20_000);
  expect(invoke).toHaveBeenCalledTimes(calls);
});

it('restores recovery if the native app reports ready but never navigates', async () => {
  const { invoke } = startSplash((action) =>
    action === 'backend_status' ? { state: 'ready', attempt: 19 } : undefined,
  );
  await vi.advanceTimersByTimeAsync(15_000);
  expectUsableRecovery('backend_window_unavailable');
  fireEvent.click(recovery().retry);
  expect(invoke).toHaveBeenCalledWith('backend_retry', {
    observedAttempt: 19,
    replaceReady: true,
  });
});
