// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Accessible page zoom inside the installed Windows app.
 * Scope: The WebView's zoom factor, Windows keyboard shortcuts and per-device preferences.
 * Does NOT belong: Browser zoom, reader-specific text sizing, or native window decorations.
 */
import type { ReactNode } from 'react';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { desktop, isDesktop } from '@/lib/desktop';
import { readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';

export const DESKTOP_ZOOM_LEVELS = [80, 90, 100, 110, 125, 150, 175, 200] as const;
const DEFAULT = 100;
const STORAGE_KEY = 'ttsnative.desktop.zoom';
const SHORTCUTS = new Map([
  ['-', -1],
  ['=', 1],
  ['+', 1],
  ['0', 0],
]);

type ZoomLevel = (typeof DESKTOP_ZOOM_LEVELS)[number];
type ZoomPreference = {
  level: ZoomLevel;
  setLevel: (level: ZoomLevel) => void;
  reset: () => void;
  failed: boolean;
};

const DesktopZoom = createContext<ZoomPreference | null>(null);

function restoreStoredLevel(): ZoomLevel {
  const stored = readDeviceSetting(STORAGE_KEY);
  return DESKTOP_ZOOM_LEVELS.find((level) => level === stored) ?? DEFAULT;
}

export function DesktopZoomProvider({ children }: Readonly<{ children: ReactNode }>) {
  const native = isDesktop();
  const [level, setLevel] = useState(restoreStoredLevel);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!native) return;
    let current = true;
    async function apply() {
      try {
        await desktop.setZoom(level / 100);
        if (current) {
          saveDeviceSetting(STORAGE_KEY, level);
          setFailed(false);
        }
      } catch {
        if (current) setFailed(true);
      }
    }
    void apply();
    return () => {
      current = false;
    };
  }, [native, level]);

  useEffect(() => {
    if (!native) return;
    function shortcut(event: KeyboardEvent) {
      if (!event.ctrlKey || event.altKey) return;
      const step = SHORTCUTS.get(event.key);
      if (step === undefined) return;
      event.preventDefault();
      setLevel((value) => {
        if (step === 0) return DEFAULT;
        return DESKTOP_ZOOM_LEVELS[DESKTOP_ZOOM_LEVELS.indexOf(value) + step] ?? value;
      });
    }
    globalThis.addEventListener('keydown', shortcut);
    return () => globalThis.removeEventListener('keydown', shortcut);
  }, [native]);

  const preference = useMemo(
    () => (native ? { level, setLevel, failed, reset: () => setLevel(DEFAULT) } : null),
    [native, level, failed],
  );
  return <DesktopZoom.Provider value={preference}>{children}</DesktopZoom.Provider>;
}

export function useDesktopZoom() {
  return useContext(DesktopZoom);
}
