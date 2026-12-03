// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: How the reader's text looks on this device: size, line spacing, letter spacing and typeface.
 * Scope: Reads and saves the choice in localStorage (per device, like the theme), and turns it into
 *   the style and attributes the reading text uses.
 * Does NOT belong: The controls (Settings → Appearance) or the text itself (DocumentText).
 */
import type { CSSProperties } from 'react';
import { useCallback, useState } from 'react';

export type TextSize = 'small' | 'medium' | 'large' | 'xlarge';
export type LineSpacing = 'compact' | 'normal' | 'relaxed';
export type Typeface = 'serif' | 'sans';
export type LetterSpacing = 'normal' | 'wide';
export type HighlightMode = 'words' | 'sentence' | 'off';

export interface ReadingText {
  size: TextSize;
  spacing: LineSpacing;
  typeface: Typeface;
  highlight: HighlightMode;
  letters: LetterSpacing; // wider letter and word spacing helps some readers, including many with dyslexia
}

export const DEFAULT_READING_TEXT: ReadingText = {
  size: 'medium',
  spacing: 'normal',
  typeface: 'serif',
  letters: 'normal',
  highlight: 'words',
};
const SIZES: readonly { value: TextSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
  { value: 'xlarge', label: 'Extra large' },
];
const SPACINGS: readonly { value: LineSpacing; label: string }[] = [
  { value: 'compact', label: 'Compact' },
  { value: 'normal', label: 'Normal' },
  { value: 'relaxed', label: 'Relaxed' },
];
const TYPEFACES: readonly { value: Typeface; label: string }[] = [
  { value: 'serif', label: 'Serif' },
  { value: 'sans', label: 'Sans serif' },
];
const LETTER_OPTIONS: readonly { value: LetterSpacing; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'wide', label: 'Wider' },
];
const HIGHLIGHTS: readonly { value: HighlightMode; label: string }[] = [
  { value: 'words', label: 'Sentence and words' },
  { value: 'sentence', label: 'Sentence' },
  { value: 'off', label: 'Off' },
];
/** Reading preferences shared by Settings and the Reader's appearance dialog. */
export const READING_CHOICES = {
  size: SIZES,
  spacing: SPACINGS,
  typeface: TYPEFACES,
  letters: LETTER_OPTIONS,
  highlight: HIGHLIGHTS,
};

const STORAGE_KEY = 'ltts.readingText';
const SCALES: Record<TextSize, number> = { small: 0.9, medium: 1, large: 1.15, xlarge: 1.32 };
const LEADING: Record<LineSpacing, number> = { compact: 1.55, normal: 1.8, relaxed: 2.05 };
// Tracking and word spacing in em, within what readability guidance (WCAG 1.4.12) allows for.
const LETTERS: Record<LetterSpacing, readonly [number, number]> = {
  normal: [0, 0],
  wide: [0.06, 0.16],
};

function pick<T extends string>(value: unknown, allowed: Record<T, unknown>, fallback: T): T {
  return typeof value === 'string' && Object.hasOwn(allowed, value) ? (value as T) : fallback;
}

export function readReadingText(): ReadingText {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>;
    return {
      size: pick(saved.size, SCALES, DEFAULT_READING_TEXT.size),
      spacing: pick(saved.spacing, LEADING, DEFAULT_READING_TEXT.spacing),
      typeface: pick(saved.typeface, { serif: 1, sans: 1 }, DEFAULT_READING_TEXT.typeface),
      letters: pick(saved.letters, LETTERS, DEFAULT_READING_TEXT.letters),
      highlight: pick(
        saved.highlight,
        { words: 1, sentence: 1, off: 1 },
        DEFAULT_READING_TEXT.highlight,
      ),
    };
  } catch {
    return DEFAULT_READING_TEXT;
  }
}

function saveReadingText(choice: ReadingText): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
  } catch {
    // Storage unavailable: the setting still applies until the page closes.
  }
}

/** The reading-text choice, a setter, and its default reset on this device. */
export function useReadingText(): [
  ReadingText,
  (change: Partial<ReadingText>) => void,
  () => void,
] {
  const [text, setText] = useState(readReadingText);
  const update = useCallback((change: Partial<ReadingText>) => {
    setText((current) => {
      const next = { ...current, ...change };
      saveReadingText(next);
      return next;
    });
  }, []);
  const restore = useCallback(() => {
    saveReadingText(DEFAULT_READING_TEXT);
    setText(DEFAULT_READING_TEXT);
  }, []);
  return [text, update, restore];
}

/** Style for `.reader-text`: the scale and line height it reads from CSS variables. */
export function readingTextStyle(text: ReadingText): CSSProperties {
  return {
    '--reader-scale': SCALES[text.size],
    '--reader-leading': LEADING[text.spacing],
    '--reader-tracking': `${LETTERS[text.letters][0]}em`,
    '--reader-word-spacing': `${LETTERS[text.letters][1]}em`,
  } as CSSProperties;
}
