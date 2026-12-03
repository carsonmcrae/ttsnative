// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Personalize the Writing Desk editing canvas on this device.
 * Scope: Appearance CSS for visual and Markdown editing.
 * Does NOT belong: Manuscript styling or export options.
 */
import type { CSSProperties } from 'react';
import {
  readAppearanceOptions,
  readAppearanceSetting,
  saveAppearanceSetting,
  useAppearanceSetting,
} from './appearanceSetting';

export const WRITING_APPEARANCE_OPTIONS = {
  canvas: { theme: 'Theme default', paper: 'Page', plain: 'Plain' },
  typeface: { serif: 'Serif', sans: 'Sans serif', mono: 'Monospace' },
  size: { normal: 'Normal', large: 'Large', xlarge: 'Extra large' },
  spacing: { compact: 'Compact', normal: 'Normal', relaxed: 'Relaxed' },
  width: { theme: 'Theme default', narrow: 'Narrow', standard: 'Standard', full: 'Full' },
} as const;

type WritingAppearance = {
  -readonly [
    K in keyof typeof WRITING_APPEARANCE_OPTIONS
  ]: keyof (typeof WRITING_APPEARANCE_OPTIONS)[K];
};

export const WRITING_APPEARANCE_KEY = 'ltts.writingAppearance';
const DEFAULT_WRITING_APPEARANCE: WritingAppearance = {
  canvas: 'theme',
  typeface: 'serif',
  size: 'normal',
  spacing: 'normal',
  width: 'theme',
};
const FONT = {
  serif: 'var(--font-serif)',
  sans: 'var(--font-sans)',
  mono: 'var(--font-mono)',
} as const;
const SIZE = { normal: '1rem', large: '1.2rem', xlarge: '1.4rem' } as const;
const LEADING = { compact: 1.45, normal: 1.65, relaxed: 1.95 } as const;
const WIDTH = {
  theme: 'var(--writing-theme-width, 100%)',
  narrow: '52ch',
  standard: '68ch',
  full: '100%',
} as const;

function decodeWritingAppearance(value: unknown): WritingAppearance {
  return readAppearanceOptions(value, DEFAULT_WRITING_APPEARANCE, WRITING_APPEARANCE_OPTIONS);
}

export function useWritingAppearance() {
  const appearance = useAppearanceSetting(WRITING_APPEARANCE_KEY, decodeWritingAppearance);
  const update = (change: Partial<WritingAppearance>) =>
    saveAppearanceSetting(WRITING_APPEARANCE_KEY, {
      ...decodeWritingAppearance(readAppearanceSetting(WRITING_APPEARANCE_KEY)),
      ...change,
    });
  const restore = () => saveAppearanceSetting(WRITING_APPEARANCE_KEY, DEFAULT_WRITING_APPEARANCE);
  return [appearance, update, restore] as const;
}

export function writingAppearanceStyle(value: WritingAppearance): CSSProperties {
  return {
    '--writing-font': FONT[value.typeface],
    '--writing-size': SIZE[value.size],
    '--writing-leading': LEADING[value.spacing],
    '--writing-width': WIDTH[value.width],
  } as CSSProperties;
}
