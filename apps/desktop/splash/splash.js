// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Drive the desktop start-up screen from the app's backend status.
 * Scope: Polls `backend_status` until the server is ready (the app then loads the reader itself) or
 *   failed (shows the reason, a redacted bug draft, and the recovery actions).
 * Does NOT belong: Starting the server (src-tauri/src/backend.rs).
 */
const mac = window.__TTSNATIVE_MAC_PREVIEW__ === true;
const invoke = window.__TAURI__?.core?.invoke;
const appWindow = window.__TAURI__?.window?.getCurrentWindow();

const element = (id) => document.getElementById(id);
const POLL_INTERVAL_MS = 400;
const SLOW_AFTER_MS = 20_000;
const IPC_TIMEOUT_MS = 10_000;
// Give the native engine's three-minute watchdog time to stop the process and report its error.
const START_TIMEOUT_MS = 210_000;
const OPEN_TIMEOUT_MS = 15_000;
const retry = element('retry');
let appVersion;
let report;
let observedAttempt;
let replaceReady = false;

async function invokeWithTimeout(command, args) {
  let timer;
  try {
    return await Promise.race([
      invoke(command, args),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('The desktop app did not respond.')),
          IPC_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function createId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return 'TTS-' + Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function updateDraft() {
  if (!report) return;
  const { id, code } = report;
  const reference = 'Error ID: ' + id;
  const draft = new URLSearchParams({
    template: 'bug_report.yml',
    title: 'Application error ' + id,
    what: reference + '\n\nSteps to reproduce:\n\nExpected behavior:\n\nWhat happened:\n',
    diagnostics:
      reference + '\nArea: ' + (mac ? 'macOS preview' : 'Windows') + ' startup\nCode: ' + code,
  });
  if (appVersion) draft.set('version', appVersion);
  element('report').search = draft.toString();
}

async function logFallback(id, code) {
  try {
    await invokeWithTimeout('startup_error_report', { errorId: id, code });
  } catch {
    // If native calls or disk writes are unavailable, the reference is still useful on the screen.
    console.error('[TTSNative] Could not save the startup error locally', { id, code });
  }
}

function showFailure({ message, detail, errorId }, code) {
  const hasNativeId =
    typeof errorId === 'string' && errorId.length === 20 && /^TTS-[0-9a-f]{16}$/.test(errorId);
  const id = hasNativeId ? errorId : createId();
  report = { id, code };
  element('failure-id').textContent = id;
  updateDraft();
  element('spinner').hidden = true;
  element('status').textContent = '';
  element('failure-message').textContent = message;
  element('failure-details').hidden = !detail;
  element('failure-detail').textContent = detail ?? '';
  element('failure').hidden = false;
  retry.disabled = false;
  retry.focus();
  if (!hasNativeId) void logFallback(id, code);
}

function showTimeout() {
  showFailure(
    { message: "TTSNative's reading engine took too long to start." },
    'backend_start_timeout',
  );
}

async function poll(started) {
  if (Date.now() - started >= START_TIMEOUT_MS) {
    showTimeout();
    return;
  }
  let status;
  try {
    status = await invokeWithTimeout('backend_status');
    if (!['starting', 'ready', 'failed'].includes(status?.state)) {
      throw new Error('The desktop app returned an unknown startup state.');
    }
  } catch {
    showFailure(
      { message: "TTSNative couldn't check whether the reading engine started." },
      'backend_status_unavailable',
    );
    return;
  }
  observedAttempt = Number.isSafeInteger(status.attempt) ? status.attempt : undefined;
  replaceReady = status.state === 'ready';
  if (status.state === 'failed') {
    showFailure(status, 'backend_start_failed');
    return;
  }
  if (status.state === 'ready') {
    // Normally native navigation replaces this page immediately. Recover if it never arrives.
    setTimeout(() => {
      showFailure(
        { message: 'The reading engine started, but TTSNative could not open it.' },
        'backend_window_unavailable',
      );
    }, OPEN_TIMEOUT_MS);
    return;
  }
  if (Date.now() - started > SLOW_AFTER_MS) {
    element('status').textContent = mac
      ? 'Still starting… The first launch can take a minute while your Mac checks the new files.'
      : 'Still starting… The first start after installing can take a minute while Windows checks the new files.';
  }
  setTimeout(() => void poll(started), POLL_INTERVAL_MS);
}

async function startAgain() {
  if (retry.disabled) return;
  retry.disabled = true;
  element('spinner').hidden = false;
  element('action-status').textContent = '';
  element('status').textContent = 'Starting the reading engine…';
  const started = Date.now();
  try {
    await invokeWithTimeout('backend_retry', { observedAttempt, replaceReady });
  } catch {
    showFailure(
      { message: "TTSNative couldn't restart the reading engine." },
      'backend_retry_failed',
    );
    return;
  }
  await poll(started);
}

async function recoveryAction(command, args, errorMessage) {
  const status = element('action-status');
  status.textContent = '';
  try {
    await invokeWithTimeout(command, args);
  } catch {
    status.textContent = errorMessage;
  }
}

async function loadVersion() {
  try {
    const version = await invokeWithTimeout('plugin:app|version');
    // Build metadata and custom pre-releases can contain private branch names.
    if (typeof version === 'string') {
      appVersion = /^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}(?:-dev\.[0-9]{1,8})?(?=$|[-+])/.exec(
        version,
      )?.[0];
      updateDraft();
    }
  } catch {
    // Drafts and recovery still work if the package version is unavailable.
  }
}

retry.addEventListener('click', () => void startAgain());
element('logs').addEventListener('click', () => {
  void recoveryAction('open_folder', { which: 'logs' }, "TTSNative couldn't open the log folder.");
});
element('quit').addEventListener('click', () => {
  void recoveryAction(
    'app_quit',
    undefined,
    mac ? 'Use Command-Q to quit TTSNative.' : 'Use Alt+F4 to quit TTSNative.',
  );
});
element('minimize-window').addEventListener('click', () => void appWindow?.minimize());
element('maximize-window').addEventListener('click', () => void appWindow?.toggleMaximize());
element('close-window').addEventListener('click', () => void appWindow?.close());

if (mac) {
  // The Mac has native window controls even while the server starts.
  document.querySelector('.titlebar')?.remove();
  element('reinstall').textContent =
    'If this keeps happening, rebuild the macOS preview with npm run desktop:mac. Review logs before sharing them.';
}

void poll(Date.now());
void loadVersion();
