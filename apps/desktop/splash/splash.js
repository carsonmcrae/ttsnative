// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Drive the desktop start-up screen from the app's backend status.
 * Scope: Polls `backend_status` until the server is ready (the app then loads the reader itself) or
 *   failed (shows the reason, a redacted bug draft, and the recovery actions).
 * Does NOT belong: Starting the server (src-tauri/src/backend.rs).
 */
const { invoke } = window.__TAURI__.core;
const appWindow = window.__TAURI__.window.getCurrentWindow();

const element = (id) => document.getElementById(id);
const SLOW_AFTER_MS = 20_000;
const started = Date.now();

function showFailure(status) {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const id = 'TTS-' + Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const code = 'backend_start_failed';
  const reference = 'Error ID: ' + id;
  element('failure-id').textContent = id;
  element('report').search = new URLSearchParams({
    template: 'bug_report.yml',
    title: 'Application error ' + id,
    what: reference + '\n\nSteps to reproduce:\n\nExpected behavior:\n\nWhat happened:\n',
    diagnostics: reference + '\nArea: Windows startup\nCode: ' + code,
  }).toString();
  console.error('[TTSNative] Operation failed', { id, code });
  element('spinner').hidden = true;
  element('status').textContent = '';
  element('failure').hidden = false;
  element('failure-message').textContent = status.message;
  element('failure-details').hidden = !status.detail;
  element('failure-detail').textContent = status.detail ?? '';
  element('retry').focus();
}

async function poll() {
  let status;
  try {
    status = await invoke('backend_status');
  } catch {
    status = { state: 'starting' };
  }
  if (status.state === 'failed') {
    showFailure(status);
    return;
  }
  if (status.state === 'starting' && Date.now() - started > SLOW_AFTER_MS) {
    element('status').textContent =
      'Still starting… The first start after installing can take a minute while Windows checks the new files.';
  }
  setTimeout(poll, 400);
}

element('retry').addEventListener('click', () => {
  element('failure').hidden = true;
  element('spinner').hidden = false;
  element('status').textContent = 'Starting the reading engine…';
  void invoke('backend_retry').then(() => setTimeout(poll, 400));
});
element('logs').addEventListener('click', () => void invoke('open_folder', { which: 'logs' }));
element('quit').addEventListener('click', () => void invoke('app_quit'));
element('minimize-window').addEventListener('click', () => void appWindow.minimize());
element('maximize-window').addEventListener('click', () => void appWindow.toggleMaximize());
element('close-window').addEventListener('click', () => void appWindow.close());

void poll();
