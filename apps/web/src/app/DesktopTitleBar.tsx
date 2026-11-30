// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Show in-app history and the current route across desktop and browser.
 * Scope: Browser and WebView navigation, plus window controls for the installed Windows app.
 * Does NOT belong: Routing definitions or document playback.
 */
import { ArrowLeft, ArrowRight, Minus, Square, X } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { desktop } from '@/lib/desktop';

const PAGE_NAMES: Readonly<Record<string, string>> = {
  library: 'Library',
  explore: 'Included books',
  read: 'Reader',
  'agent-read': 'Reader',
  'desktop-open': 'Reader',
  'share-target': 'Library',
  voices: 'Voices',
  studio: 'Voice Studio',
  exports: 'Exports',
  settings: 'Settings',
  help: 'Help & Tutorials',
};

function listenToHistory(change: () => void) {
  const history = globalThis.navigation;
  history?.addEventListener('currententrychange', change);
  return () => history?.removeEventListener('currententrychange', change);
}

function canGoBack(): boolean {
  return globalThis.navigation?.canGoBack ?? false;
}

function canGoForward(): boolean {
  return globalThis.navigation?.canGoForward ?? false;
}

/** Older browsers use the consecutive indexes React Router writes into the history state. */
function useHistoryButtons() {
  const { key } = useLocation();
  const action = useNavigationType();
  const index: unknown = globalThis.history.state?.idx;
  const current = typeof index === 'number' ? index : 0;
  const [seen, setSeen] = useState({ key, end: current });
  const end = action === 'PUSH' && key !== seen.key ? current : Math.max(current, seen.end);
  if (key !== seen.key) setSeen({ key, end });

  const back = useSyncExternalStore(listenToHistory, canGoBack);
  const forward = useSyncExternalStore(listenToHistory, canGoForward);
  return globalThis.navigation ? { back, forward } : { back: current > 0, forward: current < end };
}

const CONTROL =
  'grid h-9 w-11 place-items-center text-muted outline-offset-[-3px] hover:bg-surface-2 hover:text-text disabled:opacity-35 disabled:hover:bg-transparent';
const CAPTION_CONTROL = CONTROL + ' h-full';

export function DesktopTitleBar({ nativeWindow = true }: Readonly<{ nativeWindow?: boolean }>) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { back, forward } = useHistoryButtons();
  const dragRegion = nativeWindow ? true : undefined;
  const heading = PAGE_NAMES[pathname.slice(1).split('/', 1).join('')] ?? 'TTSNative';
  return (
    <header className="grid h-10 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-line bg-surface select-none">
      <div className="flex h-full min-w-0 items-center" data-tauri-drag-region={dragRegion}>
        <nav aria-label="Page history" className="flex px-1">
          <button
            type="button"
            className={CONTROL}
            aria-label="Go back"
            title="Go back"
            disabled={!back}
            onClick={() => void navigate(-1)}
          >
            <ArrowLeft size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={CONTROL}
            aria-label="Go forward"
            title="Go forward"
            disabled={!forward}
            onClick={() => void navigate(1)}
          >
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </nav>
      </div>
      <div
        data-tauri-drag-region={dragRegion}
        className="grid h-full place-items-center truncate px-2 text-xs font-semibold text-text"
      >
        {heading}
      </div>
      {nativeWindow ? (
        <div data-tauri-drag-region className="flex h-full min-w-0 items-stretch justify-end">
          <button
            type="button"
            className={CAPTION_CONTROL}
            aria-label="Minimize window"
            title="Minimize"
            onClick={() => void desktop.windowAction('minimize')}
          >
            <Minus size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={CAPTION_CONTROL}
            aria-label="Maximize or restore window"
            title="Maximize or restore"
            onClick={() => void desktop.windowAction('toggleMaximize')}
          >
            <Square size={12} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={CAPTION_CONTROL + ' hover:bg-red-700 hover:text-white'}
            aria-label="Close window"
            title="Close"
            onClick={() => void desktop.windowAction('close')}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </header>
  );
}
