// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Show in-app history and the current route across desktop and browser.
 * Scope: Browser and WebView navigation, plus window controls for the installed Windows app.
 * Does NOT belong: Routing definitions or document playback.
 */
import { ArrowLeft, ArrowRight, Minus, Square, X } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { useLocation, useMatch, useNavigate, useNavigationType } from 'react-router';
import { useDocument } from '@/api/queries';
import { cn } from '@/lib/cn';
import { desktop } from '@/lib/desktop';

const PAGE_NAMES: Readonly<Record<string, string>> = {
  library: 'Library',
  write: 'Writing desk',
  'simple-tts': 'Simple TTS',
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
  const reader = useMatch('/read/:documentId');
  const document = useDocument(reader?.params.documentId);
  const { back, forward } = useHistoryButtons();
  const dragRegion = nativeWindow ? true : undefined;
  const heading =
    document.data?.title ?? PAGE_NAMES[pathname.slice(1).split('/', 1).join('')] ?? 'TTSNative';
  return (
    <header
      data-desktop-title-bar={nativeWindow ? 'native' : 'browser'}
      data-tauri-drag-region={dragRegion}
      className={cn(
        'relative flex h-10 shrink-0 items-center justify-between border-b border-line bg-sidebar select-none',
        nativeWindow ? '[--title-gutter:8.25rem]' : '[--title-gutter:6rem]',
      )}
    >
      <div className="relative z-10 flex h-full items-center" data-tauri-drag-region={dragRegion}>
        <nav data-immersive-shell-chrome aria-label="Page history" className="flex px-1">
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
        className="absolute inset-y-0 right-(--title-gutter) left-[calc(var(--app-sidebar-width,0px)+var(--title-gutter))] flex min-w-0 items-center justify-center px-2 text-xs font-semibold text-text"
      >
        <span data-tauri-drag-region={dragRegion} className="truncate" title={heading}>
          {heading}
        </span>
      </div>
      {nativeWindow ? (
        <div data-tauri-drag-region className="relative z-10 flex h-full items-stretch">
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
            className={CAPTION_CONTROL + ' hover:bg-danger hover:text-danger-fg'}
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
