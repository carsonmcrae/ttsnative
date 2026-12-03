// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Resolve and persist the application theme for this device.
 * Scope: Maps theme choices to HTML attributes shared by the app and the first-paint script.
 * Does NOT belong: Palette values (styles/theme.css) or document appearance.
 */
import { useCallback } from 'react';
import { saveAppearanceSetting, useAppearanceSetting } from './appearanceSetting';
import { useDeviceChoice } from './deviceChoice';

export const CUSTOM_THEME_BASES = [
  'light',
  'dark',
  'paper',
  'sepia',
  'night',
  'contrast-light',
  'contrast-dark',
  'blush-pink',
  'sage-green',
  'sky-blue',
  'lavender',
  'forest-green',
  'ocean-blue',
  'peach-sunset',
] as const;
export const CUSTOM_THEME_ACCENTS = ['default', 'indigo', 'teal', 'berry'] as const;
export const THEME_CHOICES = ['system', ...CUSTOM_THEME_BASES, 'custom'] as const;

export type ThemeBase = (typeof CUSTOM_THEME_BASES)[number];
export type ThemeAccent = (typeof CUSTOM_THEME_ACCENTS)[number];
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type CustomTheme = Readonly<{ base: ThemeBase; accent: ThemeAccent }>;
export const THEME_LABELS: Readonly<Record<ThemeChoice, string>> = {
  system: 'System',
  light: 'Neutral Light',
  dark: 'Neutral Dark',
  paper: 'Paper',
  sepia: 'Sepia',
  night: 'Night',
  'contrast-light': 'High Contrast Light',
  'contrast-dark': 'High Contrast Dark',
  'blush-pink': 'Blush Pink',
  'sage-green': 'Sage Green',
  'sky-blue': 'Sky Blue',
  lavender: 'Lavender',
  'forest-green': 'Forest Green',
  'ocean-blue': 'Ocean Blue',
  'peach-sunset': 'Peach Sunset',
  custom: 'Custom',
};
export const DEFAULT_THEME: ThemeChoice = 'system';
export const DEFAULT_CUSTOM_THEME: CustomTheme = { base: 'paper', accent: 'default' };

const STORAGE_KEY = 'ltts.theme';
const CUSTOM_KEY = 'ltts.theme.custom';
const QUERY = '(prefers-color-scheme: dark)';
const DARK_BASES = new Set<ThemeBase>([
  'dark',
  'night',
  'contrast-dark',
  'forest-green',
  'ocean-blue',
]);

function pick<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  return choices.find((choice) => choice === value) ?? fallback;
}

function decodeChoice(value: string | null): ThemeChoice {
  return pick(value, THEME_CHOICES, DEFAULT_THEME);
}

function decodeCustom(value: unknown): CustomTheme {
  const saved = value as Partial<CustomTheme> | null | undefined;
  return {
    base: pick(saved?.base, CUSTOM_THEME_BASES, DEFAULT_CUSTOM_THEME.base),
    accent: pick(saved?.accent, CUSTOM_THEME_ACCENTS, DEFAULT_CUSTOM_THEME.accent),
  };
}

export function isDarkTheme(base: ThemeBase): boolean {
  return DARK_BASES.has(base);
}

function apply(choice: ThemeChoice, custom: CustomTheme): void {
  const root = document.documentElement;
  const prefersDark = globalThis.matchMedia?.(QUERY).matches ?? false;
  const systemTheme = prefersDark ? 'dark' : 'light';
  const theme = choice === 'system' ? systemTheme : choice;
  let base: ThemeBase;
  if (theme === 'custom') {
    base = custom.base;
    root.dataset.themeBase = custom.base;
    root.dataset.themeAccent = custom.accent;
  } else {
    base = theme;
    delete root.dataset.themeBase;
    delete root.dataset.themeAccent;
  }
  root.classList.toggle('dark', isDarkTheme(base));
  root.dataset.theme = theme;
}

export function useTheme(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const custom = useAppearanceSetting(CUSTOM_KEY, decodeCustom);
  const applyChoice = useCallback((choice: ThemeChoice) => apply(choice, custom), [custom]);
  return useDeviceChoice(STORAGE_KEY, QUERY, decodeChoice, applyChoice);
}

function saveCustom(theme: CustomTheme): void {
  saveAppearanceSetting(CUSTOM_KEY, theme);
}

export function useCustomTheme(): [CustomTheme, (theme: CustomTheme) => void] {
  return [useAppearanceSetting(CUSTOM_KEY, decodeCustom), saveCustom];
}
