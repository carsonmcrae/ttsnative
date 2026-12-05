// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: A display choice kept on this device that also follows a system setting (a media query).
 * Scope: Applies the choice now and when the system setting changes, sharing the saved preference
 *   with other controls. Used by the theme and contrast.
 * Does NOT belong: What a choice does to the page (theme.ts, contrast.ts).
 */
import { useCallback, useEffect } from 'react';
import { readAppearanceValue, saveAppearanceValue, useAppearanceValue } from './appearanceSetting';

export function useDeviceChoice<T extends string>(
  key: string,
  query: string,
  decode: (value: string | null) => T,
  apply: (choice: T) => void,
): [T, (choice: T) => void] {
  const choice = decode(useAppearanceValue(key));

  useEffect(() => {
    apply(choice);
    if (!globalThis.matchMedia) return undefined;
    const media = globalThis.matchMedia(query);
    const onChange = () => apply(decode(readAppearanceValue(key)));
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [choice, query, key, decode, apply]);

  const update = useCallback(
    (next: T) => {
      saveAppearanceValue(key, next);
      apply(next);
    },
    [apply, key],
  );

  return [choice, update];
}
