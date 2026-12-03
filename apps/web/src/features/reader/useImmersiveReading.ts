// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Device-local immersive layout and reversible Reader presentation changes.
 * Scope: Remember the mode and its page settings, preserve the visible passage through reflow,
 *   and keep the escape and focus behavior local to the mounted Reader.
 * Does NOT belong: Narration state, the text renderer, or dialogs' own keyboard handling.
 */
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import { readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';

const MODE_KEY = 'ttsnative.reader.immersive';
const TOOLBAR_KEY = 'ttsnative.reader.immersive.toolbar';
export const PAGE_OPTIONS = {
  appearance: { app: 'Match app', light: 'Light', dark: 'Dark', sepia: 'Sepia' },
  width: { narrow: 'Narrow', standard: 'Standard', wide: 'Wide' },
  paragraphs: { compact: 'Compact', normal: 'Normal', relaxed: 'Relaxed' },
};
type PageAppearance = keyof (typeof PAGE_OPTIONS)['appearance'];
type PageWidth = keyof (typeof PAGE_OPTIONS)['width'];
type ParagraphSpacing = keyof (typeof PAGE_OPTIONS)['paragraphs'];

function usePageChoice<T extends string>(name: string, options: Record<T, string>, fallback: T) {
  const key = `ttsnative.reader.immersive.${name}`;
  const [value, setValue] = useState(() => {
    const saved = readDeviceSetting(key);
    return typeof saved === 'string' && Object.hasOwn(options, saved) ? (saved as T) : fallback;
  });
  const change = (next: T) => {
    setValue(next);
    saveDeviceSetting(key, next);
  };
  return [value, change] as const;
}

export function useImmersivePage() {
  const [appearance, setAppearance] = usePageChoice<PageAppearance>(
    'appearance',
    PAGE_OPTIONS.appearance,
    'app',
  );
  const [width, setWidth] = usePageChoice<PageWidth>('width', PAGE_OPTIONS.width, 'standard');
  const [paragraphs, setParagraphs] = usePageChoice<ParagraphSpacing>(
    'paragraphs',
    PAGE_OPTIONS.paragraphs,
    'normal',
  );
  return { appearance, setAppearance, width, setWidth, paragraphs, setParagraphs };
}

interface ReadingAnchor {
  scroller: HTMLElement;
  passage: Element;
  offset: number;
}

function visiblePassage(root: HTMLElement | null): ReadingAnchor | undefined {
  const text = root?.querySelector('.reader-text');
  const scroller = text?.closest('main');
  if (!text || !scroller?.scrollTop || !document.elementFromPoint) return;
  const viewport = scroller.getBoundingClientRect();
  const column = text.getBoundingClientRect();
  const top = Math.max(viewport.top + 54, column.top + 1);
  for (const distance of [0, 24, 56]) {
    const y = top + distance;
    if (y >= Math.min(viewport.bottom, column.bottom)) break;
    const passage = document.elementFromPoint(column.left + 12, y)?.closest('.reader-seg, p, h2');
    if (passage && text.contains(passage)) {
      return { scroller, passage, offset: passage.getBoundingClientRect().top - viewport.top };
    }
  }
}

export function useImmersiveMode(textRoot: RefObject<HTMLDivElement | null>) {
  const [active, setActive] = useState(() => readDeviceSetting(MODE_KEY) === true);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [toolbarVisible, setToolbarVisible] = useState(
    () => readDeviceSetting(TOOLBAR_KEY) !== false,
  );
  const [playerOpen, setPlayerOpen] = useState(false);
  const entry = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const change = useRef<{ anchor?: ReadingAnchor | undefined; keepSelection: boolean } | null>(
    null,
  );

  const switchMode = (next: boolean) => {
    const selection = document.getSelection();
    const keepSelection = Boolean(
      selection?.isCollapsed === false && textRoot.current?.contains(selection.anchorNode),
    );
    change.current = { anchor: visiblePassage(textRoot.current), keepSelection };
    setControlsOpen(false);
    setPlayerOpen(false);
    setActive(next);
    saveDeviceSetting(MODE_KEY, next);
  };

  useLayoutEffect(() => {
    const pending = change.current;
    if (!pending) return;
    change.current = null;
    if (!pending.keepSelection) (active ? trigger : entry).current?.focus({ preventScroll: true });
    const anchor = pending.anchor;
    if (anchor?.passage.isConnected) {
      const moved =
        anchor.passage.getBoundingClientRect().top -
        anchor.scroller.getBoundingClientRect().top -
        anchor.offset;
      anchor.scroller.scrollTop += moved;
    }
  }, [active]);

  const closeControls = () => {
    setControlsOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };

  const toggleToolbar = () => {
    setToolbarVisible(!toolbarVisible);
    saveDeviceSetting(TOOLBAR_KEY, !toolbarVisible);
    closeControls();
  };

  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      event.repeat ||
      document.fullscreenElement
    )
      return;
    if (
      event.target instanceof Element &&
      event.target.closest('[role="dialog"], [role="alertdialog"], [role="menu"]')
    )
      return;
    if (controlsOpen) closeControls();
    else if (playerOpen) {
      setPlayerOpen(false);
      trigger.current?.focus({ preventScroll: true });
    } else {
      const selection = document.getSelection();
      if (selection?.isCollapsed === false && textRoot.current?.contains(selection.anchorNode))
        return;
      switchMode(false);
    }
    event.preventDefault();
  });

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => escape(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  return {
    mode: {
      active,
      switchMode,
      controlsOpen,
      setControlsOpen,
      playerOpen,
      setPlayerOpen,
      toolbarVisible,
      toggleToolbar,
    },
    entry,
    trigger,
  };
}

function subscribeFullscreen(change: () => void) {
  document.addEventListener('fullscreenchange', change);
  return () => document.removeEventListener('fullscreenchange', change);
}

function isFullscreen() {
  return Boolean(document.fullscreenElement);
}

export function useReaderFullscreen() {
  const supported =
    document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function';
  const active = useSyncExternalStore(subscribeFullscreen, isFullscreen);
  const [failed, setFailed] = useState(false);
  const toggle = async () => {
    setFailed(false);
    try {
      if (active) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setFailed(true);
    }
  };
  return { supported, active, failed, toggle };
}
