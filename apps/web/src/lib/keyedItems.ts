// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep React keys independent of list position.
 * Scope: Display data without unique IDs, including repeated identical entries.
 * Does NOT belong: Persistent IDs or localization.
 */

export function keyedItems<T>(items: readonly T[], identity: (item: T) => string) {
  const occurrences = new Map<string, number>();
  return items.map((item) => {
    const value = identity(item);
    const occurrence = occurrences.get(value) ?? 0;
    occurrences.set(value, occurrence + 1);
    return { key: value + ':' + occurrence, item };
  });
}
