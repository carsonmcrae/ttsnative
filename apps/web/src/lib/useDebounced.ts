// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Schedule expensive work after input settles.
 * Scope: A value that updates after the caller's chosen debounce interval and cancels on unmount.
 * Does NOT belong: The value shown in the input or query cache policy.
 */
import { useEffect, useState } from 'react';

export function useDebounced<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = globalThis.setTimeout(() => setSettled(value), delay);
    return () => globalThis.clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
