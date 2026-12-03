// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Typography, layout and highlighting preferences for the Reader.
 * Scope: Device defaults and optional book typography, plus the variables used by the prose.
 * Does NOT belong: App-wide theme colors or source-document formatting.
 */
import type { CSSProperties } from 'react';
import {
  readAppearanceOptions,
  readAppearanceSetting,
  saveAppearanceSetting,
  useAppearanceSetting,
} from './appearanceSetting';

export const READING_LAYOUT_OPTIONS = {
  size: { small: 'Small', medium: 'Medium', large: 'Large', xlarge: 'Extra large' },
  spacing: { compact: 'Compact', normal: 'Normal', relaxed: 'Relaxed' },
  typeface: { serif: 'Serif', sans: 'Sans serif', system: 'System sans' },
  weight: { regular: 'Regular', medium: 'Medium' },
  letters: { normal: 'Normal', wide: 'Wider' },
  alignment: { default: 'Default', left: 'Left', justify: 'Justified' },
  column: { narrow: 'Narrow', standard: 'Standard', wide: 'Wide' },
  margins: { theme: 'Theme default', compact: 'Compact', roomy: 'Roomy' },
  paragraphs: { theme: 'Theme default', compact: 'Compact', relaxed: 'Relaxed' },
  indent: { none: 'Document default', 'first-line': 'First line' },
  headings: { theme: 'Theme default', modern: 'Modern', classic: 'Classic' },
} as const;

export const READING_TEXT_OPTIONS = {
  ...READING_LAYOUT_OPTIONS,
  highlight: { words: 'Sentence and words', sentence: 'Sentence', off: 'Off' },
} as const;
export type HighlightMode = keyof typeof READING_TEXT_OPTIONS.highlight;
export type ReadingLayout = {
  -readonly [K in keyof typeof READING_LAYOUT_OPTIONS]: keyof (typeof READING_LAYOUT_OPTIONS)[K];
};
export type ReadingText = ReadingLayout & { highlight: HighlightMode };

const DEFAULT_READING_LAYOUT: ReadingLayout = {
  size: 'medium',
  spacing: 'normal',
  typeface: 'serif',
  weight: 'regular',
  letters: 'normal',
  alignment: 'default',
  column: 'standard',
  margins: 'theme',
  paragraphs: 'theme',
  indent: 'none',
  headings: 'theme',
};

export const DEFAULT_READING_TEXT: ReadingText = { ...DEFAULT_READING_LAYOUT, highlight: 'words' };
export const READING_TEXT_KEY = 'ltts.readingText';
const SCALES = { small: 0.9, medium: 1, large: 1.15, xlarge: 1.32 } as const;
const LEADING = { compact: 1.55, normal: 1.8, relaxed: 2.05 } as const;
const LETTERS = { normal: [0, 0], wide: [0.06, 0.16] } as const;
const COLUMNS = { narrow: '54ch', standard: '68ch', wide: '84ch' } as const;
const MARGINS = {
  theme: 'var(--reader-theme-padding, 0px)',
  compact: 'min(0.75rem, 3vw)',
  roomy: 'min(2.75rem, 5vw)',
} as const;
const PARAGRAPHS = {
  theme: 'var(--reader-theme-paragraph-space, 1.1em)',
  compact: '0.55em',
  relaxed: '1.45em',
} as const;
const ALIGNMENTS = { default: 'start', left: 'left', justify: 'justify' } as const;

function decodeReadingText(value: unknown): ReadingText {
  return readAppearanceOptions(value, DEFAULT_READING_TEXT, READING_TEXT_OPTIONS);
}

export function readReadingText(): ReadingText {
  return decodeReadingText(readAppearanceSetting(READING_TEXT_KEY));
}

export function useReadingText() {
  const text = useAppearanceSetting(READING_TEXT_KEY, decodeReadingText);
  const update = (change: Partial<ReadingText>) =>
    saveAppearanceSetting(READING_TEXT_KEY, { ...readReadingText(), ...change });
  const restore = () => saveAppearanceSetting(READING_TEXT_KEY, DEFAULT_READING_TEXT);
  return [text, update, restore] as const;
}

function decodeBookLayout(value: unknown): ReadingLayout | null {
  return value && typeof value === 'object'
    ? readAppearanceOptions(value, DEFAULT_READING_LAYOUT, READING_LAYOUT_OPTIONS)
    : null;
}

export function useBookReadingLayout(documentId: string) {
  const key = 'ltts.readingLayout.book.' + documentId;
  const layout = useAppearanceSetting(key, decodeBookLayout);
  return [layout, (value: ReadingLayout | null) => saveAppearanceSetting(key, value)] as const;
}

export function readingLayoutDefaults(text: ReadingText): ReadingLayout {
  return readAppearanceOptions(text, DEFAULT_READING_LAYOUT, READING_LAYOUT_OPTIONS);
}

export function readingTextStyle(text: ReadingLayout): CSSProperties {
  const [tracking, wordSpacing] = LETTERS[text.letters];
  return {
    '--reader-scale': SCALES[text.size],
    '--reader-leading': LEADING[text.spacing],
    '--reader-tracking': tracking + 'em',
    '--reader-word-spacing': wordSpacing + 'em',
    '--reader-weight': text.weight === 'medium' ? 500 : 400,
    '--reader-column': COLUMNS[text.column],
    '--reader-padding': MARGINS[text.margins],
    '--reader-paragraph-space': PARAGRAPHS[text.paragraphs],
    '--reader-align': ALIGNMENTS[text.alignment],
  } as CSSProperties;
}
