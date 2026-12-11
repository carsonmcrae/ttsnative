// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for the per-device theme preference hook.
 * Scope: Reading and saving the choice (including blocked storage), applying the `dark` class, and
 *   following the operating system's colour scheme when "system" is chosen.
 * Does NOT belong: Theme controls in Settings (settings tests).
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CUSTOM_THEME, useCustomTheme, useTheme } from './theme';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.themeBase;
  delete document.documentElement.dataset.themeAccent;
});

/** A matchMedia stub whose dark-mode answer can be flipped, notifying change listeners. */
function systemScheme(dark: boolean) {
  const listeners = new Set<() => void>();
  const media = {
    matches: dark,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', () => media);
  return {
    listeners,
    set(next: boolean) {
      media.matches = next;
      for (const listener of listeners) listener();
    },
  };
}

describe('useTheme', () => {
  it('starts from the saved choice and applies it', () => {
    localStorage.setItem('ltts.theme', 'dark');
    const { result } = renderHook(() => useTheme());
    expect(result.current[0]).toBe('dark');
    expect(document.documentElement).toHaveClass('dark');
  });

  it('syncs live theme controls and applies changes from another tab', () => {
    const { result } = renderHook(() => ({ first: useTheme(), second: useTheme() }));
    act(() => result.current.first[1]('paper'));
    expect(result.current.second[0]).toBe('paper');

    localStorage.setItem('ltts.theme', 'sepia');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'other' })));
    expect(result.current.second[0]).toBe('paper');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'ltts.theme' })));
    expect(result.current.second[0]).toBe('sepia');
    expect(document.documentElement).toHaveAttribute('data-theme', 'sepia');

    localStorage.clear();
    act(() => window.dispatchEvent(new StorageEvent('storage')));
    expect(result.current.first[0]).toBe('system');
  });

  it('ignores unknown saved values and follows the system scheme live', () => {
    localStorage.setItem('ltts.theme', 'unknown');
    const scheme = systemScheme(true);
    const { result, unmount } = renderHook(() => useTheme());
    expect(result.current[0]).toBe('system');
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    act(() => scheme.set(false));
    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    unmount();
    expect(scheme.listeners.size).toBe(0);
  });

  it.each([
    ['light', false],
    ['dark', true],
    ['paper', false],
    ['sepia', false],
    ['night', true],
    ['contrast-light', false],
    ['contrast-dark', true],
    ['blush-pink', false],
    ['sage-green', false],
    ['sky-blue', false],
    ['lavender', false],
    ['forest-green', true],
    ['ocean-blue', true],
    ['peach-sunset', false],
  ] as const)('keeps the explicit %s theme across system changes', (choice, dark) => {
    const scheme = systemScheme(!dark);
    const { result } = renderHook(() => useTheme());
    act(() => result.current[1](choice));
    act(() => scheme.set(dark));
    act(() => scheme.set(!dark));
    expect(document.documentElement).toHaveAttribute('data-theme', choice);
    expect(document.documentElement.classList.contains('dark')).toBe(dark);
    expect(localStorage.getItem('ltts.theme')).toBe(choice);
  });

  it('applies a custom base and accent immediately and on remount', () => {
    const { result, unmount } = renderHook(() => ({
      choice: useTheme(),
      custom: useCustomTheme(),
    }));
    act(() => result.current.custom[1]({ base: 'night', accent: 'berry' }));
    expect(document.documentElement).not.toHaveAttribute('data-theme-accent');
    act(() => result.current.choice[1]('custom'));
    expect(document.documentElement).toHaveAttribute('data-theme', 'custom');
    expect(document.documentElement).toHaveAttribute('data-theme-base', 'night');
    expect(document.documentElement).toHaveClass('dark');
    act(() => result.current.custom[1]({ base: 'sepia', accent: 'teal' }));
    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement).toHaveAttribute('data-theme-accent', 'teal');
    unmount();
    const { result: restored } = renderHook(() => ({
      choice: useTheme(),
      custom: useCustomTheme(),
    }));
    expect(restored.current.custom[0]).toEqual({ base: 'sepia', accent: 'teal' });
    act(() => restored.current.choice[1]('paper'));
    expect(document.documentElement).not.toHaveAttribute('data-theme-base');
    expect(document.documentElement).not.toHaveAttribute('data-theme-accent');
  });

  it.each(['{bad json', '{"base":"invalid","accent":"invalid"}'])(
    'uses safe custom defaults for invalid saved data',
    (stored) => {
      localStorage.setItem('ltts.theme', 'custom');
      localStorage.setItem('ltts.theme.custom', stored);
      const { result } = renderHook(() => ({ choice: useTheme(), custom: useCustomTheme() }));
      expect(result.current.custom[0]).toEqual(DEFAULT_CUSTOM_THEME);
      expect(document.documentElement).toHaveAttribute('data-theme-base', 'paper');
      expect(document.documentElement).toHaveAttribute('data-theme-accent', 'default');
    },
  );

  it('keeps custom changes for this session when a storage write fails', () => {
    localStorage.setItem('ltts.theme', 'custom');
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => ({ choice: useTheme(), custom: useCustomTheme() }));
    act(() => result.current.custom[1]({ base: 'dark', accent: 'indigo' }));
    expect(document.documentElement).toHaveAttribute('data-theme-base', 'dark');
    expect(document.documentElement).toHaveAttribute('data-theme-accent', 'indigo');
    write.mockRestore();
    act(() => result.current.custom[1](DEFAULT_CUSTOM_THEME));
  });

  it('works without matchMedia and with storage blocked', () => {
    vi.stubGlobal('matchMedia', undefined);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useTheme());
    expect(result.current[0]).toBe('system');
    expect(document.documentElement).not.toHaveClass('dark');
    act(() => result.current[1]('dark'));
    expect(result.current[0]).toBe('dark');
    expect(document.documentElement).toHaveClass('dark');
  });
});
