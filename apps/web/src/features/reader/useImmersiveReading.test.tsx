// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise reversible immersive presentation changes without starting audio.
 * Scope: Escape priority, fullscreen failures, selection and scroll preservation.
 * Does NOT belong: Native WebView2 fullscreen integration.
 */
import { act, renderHook } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { useImmersiveMode } from './useImmersiveReading';

const restore: (() => void)[] = [];
function property(target: object, name: string, value: unknown) {
  const previous = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, writable: true, value });
  restore.push(() => {
    if (previous) Object.defineProperty(target, name, previous);
    else Reflect.deleteProperty(target, name);
  });
}

afterEach(() => {
  restore
    .splice(0)
    .reverse()
    .forEach((undo) => undo());
  localStorage.clear();
});

function escape(target: Window | HTMLElement = window, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    cancelable: true,
    ...options,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

it('closes controls, then the player, then the immersive view without swallowing dialog Escape', () => {
  const { result } = renderHook(() => useImmersiveMode(createRef<HTMLDivElement>()));
  act(() => result.current.mode.switchMode(true));
  act(() => {
    result.current.mode.setPlayerOpen(true);
    result.current.mode.setControlsOpen(true);
  });
  expect(escape(window, { repeat: true }).defaultPrevented).toBe(false);
  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  document.body.append(dialog);
  try {
    expect(escape(dialog).defaultPrevented).toBe(false);
  } finally {
    dialog.remove();
  }
  expect(escape().defaultPrevented).toBe(true);
  expect(result.current.mode.controlsOpen).toBe(false);
  expect(result.current.mode.playerOpen).toBe(true);
  escape();
  expect(result.current.mode.playerOpen).toBe(false);
  escape();
  expect(result.current.mode.active).toBe(false);
});

it('keeps fullscreen active and reveals controls if the host rejects Escape', async () => {
  property(document, 'fullscreenEnabled', true);
  property(document, 'fullscreenElement', null);
  const changed = (element: HTMLElement | null) => {
    Reflect.set(document, 'fullscreenElement', element);
    document.dispatchEvent(new Event('fullscreenchange'));
  };
  const request = vi.fn(async () => changed(document.documentElement));
  const exit = vi
    .fn()
    .mockRejectedValueOnce(new Error('Host denied exit'))
    .mockImplementation(async () => changed(null));
  property(document.documentElement, 'requestFullscreen', request);
  property(document, 'exitFullscreen', exit);
  const { result } = renderHook(() => useImmersiveMode(createRef<HTMLDivElement>()));
  act(() => result.current.mode.switchMode(true));
  await act(async () => {
    expect(await result.current.mode.fullscreen.toggle()).toBe(true);
  });
  expect(result.current.mode.fullscreen.supported).toBe(true);
  expect(result.current.mode.fullscreen.active).toBe(true);
  await act(async () => {
    escape();
  });
  expect(result.current.mode.controlsOpen).toBe(true);
  expect(result.current.mode.fullscreen.failure?.error).toEqual(new Error('Host denied exit'));
  await act(async () => {
    escape();
  });
  expect(result.current.mode.fullscreen.active).toBe(false);
  expect(result.current.mode.fullscreen.failure).toBeNull();
});

it('keeps the saved zoom when a control requests the same zoom or has no next level', () => {
  const { result } = renderHook(() => useImmersiveMode(createRef<HTMLDivElement>()));
  act(() => result.current.mode.zoom.resizePage(200));
  const { zoom } = result.current.mode;
  expect(zoom.higher).toBeUndefined();
  act(() => zoom.resizePage(zoom.higher));
  act(() => zoom.resizePage(200));
  expect(result.current.mode.zoom.level).toBe(200);
  expect(localStorage.getItem('ttsnative.reader.immersive.zoom')).toBe('200');
});

it('preserves the selected passage and compensates for reflow at the visible text', () => {
  const main = document.createElement('main');
  main.innerHTML = '<div><div class="reader-text"><p>First passage.</p></div></div>';
  document.body.append(main);
  const root = createRef<HTMLDivElement>();
  root.current = main.firstElementChild as HTMLDivElement;
  const passage = main.querySelector('p')!;
  const text = main.querySelector('.reader-text')!;
  const selection = document.getSelection()!;
  const range = document.createRange();
  range.selectNodeContents(passage);
  selection.addRange(range);
  main.scrollTop = 120;
  vi.spyOn(main, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 10, 800, 500));
  vi.spyOn(text, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 20, 650, 490));
  vi.spyOn(passage, 'getBoundingClientRect')
    .mockReturnValueOnce(new DOMRect(0, 75, 600, 40))
    .mockReturnValue(new DOMRect(0, 115, 600, 40));
  const hit = vi.fn().mockReturnValueOnce(main).mockReturnValue(passage);
  property(document, 'elementFromPoint', hit);
  const { result } = renderHook(() => useImmersiveMode(root));
  try {
    act(() => result.current.mode.switchMode(true));
    expect(hit).toHaveBeenCalledTimes(2);
    expect(main.scrollTop).toBe(160);
    expect(selection.toString()).toBe('First passage.');
    expect(escape().defaultPrevented).toBe(false);
    expect(result.current.mode.active).toBe(true);
    act(() => result.current.mode.zoom.resizePage(125));
    expect(result.current.mode.zoom.level).toBe(125);
    act(() => result.current.mode.zoom.reset());
    expect(result.current.mode.zoom.level).toBe(100);
    expect(main.scrollTop).toBe(160);
  } finally {
    selection.removeAllRanges();
    main.remove();
  }
});

it('does not scroll when a short viewport has no visible text below the toolbar', () => {
  const scroller = document.createElement('main');
  const root = document.createElement('div');
  const text = document.createElement('p');
  text.className = 'reader-text';
  scroller.append(root);
  root.append(text);
  scroller.scrollTop = 40;
  const viewport = new DOMRect(0, 0, 600, 45);
  vi.spyOn(text, 'getBoundingClientRect').mockReturnValue(viewport);
  vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue(viewport);
  const hit = vi.fn();
  property(document, 'elementFromPoint', hit);
  const { result } = renderHook(() => useImmersiveMode({ current: root }));
  act(() => result.current.mode.switchMode(true));
  expect(result.current.mode.active).toBe(true);
  expect(scroller.scrollTop).toBe(40);
  expect(hit).not.toHaveBeenCalled();
});
