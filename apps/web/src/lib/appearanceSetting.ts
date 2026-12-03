// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Observe small, locally stored appearance preferences without remounting consumers.
 * Scope: Same-window updates, other tabs, and a session fallback if the browser blocks storage.
 * Does NOT belong: Schema validation or the presentation of a preference.
 */
import { useMemo, useSyncExternalStore } from 'react';

const changed = new EventTarget();
const session = new Map<string, string>();

export function readAppearanceValue(key: string): string | null {
  const fallback = session.get(key);
  if (fallback !== undefined) return fallback;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parse(value: string | null): unknown {
  try {
    return value === null ? undefined : (JSON.parse(value) as unknown);
  } catch {
    return undefined;
  }
}

export function readAppearanceSetting(key: string): unknown {
  return parse(readAppearanceValue(key));
}

export function saveAppearanceValue(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    session.delete(key);
  } catch {
    session.set(key, value);
  }
  changed.dispatchEvent(new Event(key));
}

export function saveAppearanceSetting(key: string, value: unknown): void {
  saveAppearanceValue(key, JSON.stringify(value));
}

export function useAppearanceValue(key: string): string | null {
  const store = useMemo(() => {
    const subscribe = (onChange: () => void) => {
      const sync = (event: StorageEvent) => {
        if (event.key === key || event.key === null) onChange();
      };
      changed.addEventListener(key, onChange);
      window.addEventListener('storage', sync);
      return () => {
        changed.removeEventListener(key, onChange);
        window.removeEventListener('storage', sync);
      };
    };
    return { subscribe, snapshot: () => readAppearanceValue(key) };
  }, [key]);
  return useSyncExternalStore(store.subscribe, store.snapshot);
}

export function useAppearanceSetting<T>(key: string, decode: (value: unknown) => T): T {
  const snapshot = useAppearanceValue(key);
  return useMemo(() => decode(parse(snapshot)), [decode, snapshot]);
}

type Options<T> = { readonly [K in keyof T]: Readonly<Record<T[K] & string, string>> };

export function readAppearanceOptions<T extends Record<string, string>>(
  value: unknown,
  defaults: T,
  options: Options<T>,
): T {
  if (!value || typeof value !== 'object') return defaults;
  const fields = value as Record<string, unknown>;
  const result = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof T)[]) {
    const option = fields[key as string];
    if (typeof option === 'string' && Object.hasOwn(options[key], option))
      result[key] = option as T[typeof key];
  }
  return result;
}
