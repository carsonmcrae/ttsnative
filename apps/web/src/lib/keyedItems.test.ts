// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify display keys for lists without persistent IDs.
 * Scope: Identical entries and insertion before existing entries.
 * Does NOT belong: Storage identities.
 */
import { expect, it } from 'vitest';
import { keyedItems } from './keyedItems';

it('keeps repeated entries distinct and stable after inserting an unrelated entry', () => {
  const items = keyedItems(['narration', 'dialogue', 'narration'], (item) => item);
  expect(new Set(items.map(({ key }) => key)).size).toBe(items.length);
  expect(
    keyedItems(['heading', ...items.map(({ item }) => item)], (item) => item).slice(1),
  ).toEqual(items);
});
