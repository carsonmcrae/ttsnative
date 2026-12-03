// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify restoration and synchronization of the device canvas preference.
 * Scope: Safe defaults and application of saved pattern attributes.
 * Does NOT belong: CSS rendering (Playwright).
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import {
  BACKGROUND_DESIGN_KEY,
  DEFAULT_BACKGROUND_DESIGN,
  useBackgroundDesign,
} from './backgroundDesign';

const root = document.documentElement;

afterEach(() => {
  delete root.dataset.backgroundDesign;
  delete root.dataset.backgroundIntensity;
  delete root.dataset.backgroundSpacing;
});

it('validates each saved field and applies supported patterns on mount', () => {
  localStorage.setItem(
    BACKGROUND_DESIGN_KEY,
    JSON.stringify({ design: 'graph', intensity: 50, spacing: 'wide' }),
  );
  const { result } = renderHook(() => useBackgroundDesign());
  expect(result.current[0]).toEqual({ design: 'graph', intensity: 'subtle', spacing: 'wide' });
  expect(root).toHaveAttribute('data-background-design', 'graph');
  expect(root).toHaveAttribute('data-background-intensity', 'subtle');
  expect(root).toHaveAttribute('data-background-spacing', 'wide');

  act(() => {
    localStorage.setItem(BACKGROUND_DESIGN_KEY, '{"design":"unknown"}');
    window.dispatchEvent(new StorageEvent('storage', { key: BACKGROUND_DESIGN_KEY }));
  });
  expect(result.current[0]).toEqual(DEFAULT_BACKGROUND_DESIGN);
  expect(root).not.toHaveAttribute('data-background-design');
  expect(root).not.toHaveAttribute('data-background-intensity');
  expect(root).not.toHaveAttribute('data-background-spacing');
});
