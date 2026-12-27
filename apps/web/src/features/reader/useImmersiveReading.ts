// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Device-local immersive layout and reversible Reader presentation changes.
 * Scope: Remember the mode, toolbar and zoom, preserve the visible passage through reflow,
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
const ZOOM_KEY = 'ttsnative.reader.immersive.zoom';
const ZOOM_LEVELS = [80, 90, 100, 110, 125, 150, 175, 200] as const;
const DEFAULT_ZOOM = 100;
type ZoomLevel = (typeof ZOOM_LEVELS)[number];

function readZoom(): ZoomLevel {
  const saved = readDeviceSetting(ZOOM_KEY);
  return ZOOM_LEVELS.find((level) => level === saved) ?? DEFAULT_ZOOM;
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
  const inset = Number.parseFloat(getComputedStyle(text).paddingLeft) || 0;
  const x = column.left + inset + 12;
  for (const distance of [0, 24, 56]) {
    const y = top + distance;
    if (y >= Math.min(viewport.bottom, column.bottom)) break;
    const passage = document.elementFromPoint(x, y)?.closest('.reader-seg, p, h2');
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
  const [zoom, setZoom] = useState(readZoom);
  const fullscreen = useReaderFullscreen();
  const entry = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const change = useRef<{ anchor: ReadingAnchor | undefined; restoreFocus: boolean } | null>(null);

  const switchMode = (next: boolean) => {
    const selection = document.getSelection();
    const keepSelection = Boolean(
      selection?.isCollapsed === false && textRoot.current?.contains(selection.anchorNode),
    );
    change.current = { anchor: visiblePassage(textRoot.current), restoreFocus: !keepSelection };
    setControlsOpen(false);
    setPlayerOpen(false);
    setActive(next);
    saveDeviceSetting(MODE_KEY, next);
  };

  const resizePage = (next: ZoomLevel | undefined) => {
    if (next === undefined || next === zoom) return;
    change.current = { anchor: visiblePassage(textRoot.current), restoreFocus: false };
    setZoom(next);
    saveDeviceSetting(ZOOM_KEY, next);
  };

  useLayoutEffect(() => {
    const pending = change.current;
    if (!pending) return;
    change.current = null;
    if (pending.restoreFocus) (active ? trigger : entry).current?.focus({ preventScroll: true });
    const anchor = pending.anchor;
    if (anchor?.passage.isConnected) {
      const moved =
        anchor.passage.getBoundingClientRect().top -
        anchor.scroller.getBoundingClientRect().top -
        anchor.offset;
      anchor.scroller.scrollTop += moved;
    }
  }, [active, zoom]);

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
    if (event.key !== 'Escape' || event.defaultPrevented || event.repeat) return;
    if (
      event.target instanceof Element &&
      event.target.closest('[role="dialog"], [role="alertdialog"], [role="menu"]')
    )
      return;
    if (document.fullscreenElement) {
      // WebView2 can deliver Escape to the page without handling it in the host globalThis.
      void fullscreen.exit().then((exited) => {
        if (!exited) setControlsOpen(true);
      });
    } else if (controlsOpen) closeControls();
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
    globalThis.addEventListener('keydown', onKey);
    return () => globalThis.removeEventListener('keydown', onKey);
  }, [active]);

  const zoomIndex = ZOOM_LEVELS.indexOf(zoom);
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
      fullscreen,
      zoom: {
        level: zoom,
        lower: ZOOM_LEVELS[zoomIndex - 1],
        higher: ZOOM_LEVELS[zoomIndex + 1],
        resizePage,
        reset: () => resizePage(DEFAULT_ZOOM),
      },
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

function useReaderFullscreen() {
  const supported =
    document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function';
  const active = useSyncExternalStore(subscribeFullscreen, isFullscreen);
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  const changeFullscreen = async (next: boolean) => {
    if (isFullscreen() === next) return true;
    setFailure(null);
    try {
      if (next) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
      return true;
    } catch (error) {
      setFailure({ error });
      return false;
    }
  };
  return {
    supported,
    active,
    failure,
    toggle: () => changeFullscreen(!isFullscreen()),
    exit: () => changeFullscreen(false),
  };
}
