// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify dock size can be changed with touch, pointer, wheel and keyboard.
 * Scope: Device preferences, viewport limits, and pointer capture.
 * Does NOT belong: Browser layout measurements or playback.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { DockResizeHandle, useDockSize } from './DockResize';

function Handle() {
  return <DockResizeHandle {...useDockSize()} />;
}

function viewport(width: number, height: number) {
  act(() => {
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', height);
    window.dispatchEvent(new Event('resize'));
  });
}

const setting = 'ttsnative.player.size';

afterEach(() => vi.unstubAllGlobals());

it('resizes with arrow keys, respects window limits and remembers the preferred size', async () => {
  const user = userEvent.setup();
  viewport(1280, 720);
  localStorage.setItem(setting, '1e999');
  const { unmount } = render(<Handle />);
  const grip = screen.getByRole('slider', { name: 'Player size' });
  expect(grip).toHaveAttribute('aria-valuenow', '145');
  grip.focus();
  await user.keyboard('{Home}');
  await user.keyboard('{ArrowUp}{ArrowRight}{ArrowDown}{ArrowLeft}{PageDown}');
  expect(grip).toHaveAttribute('aria-valuenow', '100');
  await user.keyboard('{End}');
  expect(grip).toHaveAttribute('aria-valuetext', '145%');
  viewport(320, 380);
  expect(grip).toHaveAttribute('aria-valuemax', '110');
  expect(grip).toHaveAttribute('aria-valuenow', '110');
  viewport(280, 300);
  expect(grip).toHaveAttribute('aria-disabled', 'true');
  viewport(1280, 720);
  expect(grip).toHaveAttribute('aria-valuetext', '145%');
  unmount();
  render(<Handle />);
  const reopened = screen.getByRole('slider', { name: 'Player size' });
  expect(reopened).toHaveAttribute('aria-valuenow', '145');
  reopened.focus();
  await user.keyboard('{Home}');
  expect(reopened).toHaveAttribute('aria-valuenow', '100');
  expect(localStorage.getItem(setting)).toBe('100');
});

it('captures a single pointer and commits the drag without writing on every move', () => {
  viewport(1280, 720);
  render(<Handle />);
  const grip = screen.getByRole('slider', { name: 'Player size' });
  const capture = vi.fn();
  Object.assign(grip, { setPointerCapture: capture });
  const touch = { pointerId: 1, pointerType: 'touch', clientY: 300, button: 0 };
  fireEvent.pointerDown(grip, { ...touch, button: 2 });
  fireEvent.pointerMove(grip, { ...touch, clientY: 245 });
  expect(capture).not.toHaveBeenCalled();
  fireEvent.pointerDown(grip, touch);
  expect(capture).toHaveBeenCalledExactlyOnceWith(1);
  expect(grip).toHaveFocus();
  fireEvent.pointerDown(grip, { ...touch, pointerId: 2 });
  fireEvent.pointerMove(grip, { ...touch, pointerId: 2, clientY: 240 });
  expect(grip).toHaveAttribute('aria-valuenow', '145');
  expect(fireEvent.wheel(grip, { deltaY: 100 })).toBe(true);
  fireEvent.pointerMove(grip, { ...touch, clientY: 360 });
  expect(grip).toHaveAttribute('aria-valuenow', '115');
  expect(localStorage.getItem(setting)).toBeNull();
  fireEvent.pointerCancel(grip, touch);
  expect(localStorage.getItem(setting)).toBe('115');
  fireEvent.lostPointerCapture(grip, touch);
  fireEvent.pointerDown(grip, touch);
  fireEvent.pointerMove(grip, { ...touch, clientY: 240 });
  fireEvent.pointerMove(grip, touch);
  fireEvent.pointerUp(grip, touch);
  expect(grip).toHaveAttribute('aria-valuenow', '115');
  expect(localStorage.getItem(setting)).toBe('115');
});

it('defaults to the viewport maximum and consumes only wheel events that change the size', async () => {
  viewport(390, 450);
  const { container } = render(<Handle />);
  const grip = screen.getByRole('slider', { name: 'Player size' });
  expect(grip).toHaveAttribute('aria-valuenow', '127');
  viewport(1280, 720);
  expect(grip).toHaveAttribute('aria-valuenow', '145');
  expect(fireEvent.wheel(grip, { deltaY: -100 })).toBe(true);
  expect(fireEvent.wheel(container, { deltaY: 100 })).toBe(true);
  expect(fireEvent.wheel(grip, { deltaX: 100, deltaY: 10 })).toBe(true);
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) {
    expect(fireEvent.wheel(grip, { deltaY: 100, [modifier]: true })).toBe(true);
  }
  expect(fireEvent.wheel(grip, { deltaY: 100, cancelable: false })).toBe(true);
  expect(localStorage.getItem(setting)).toBeNull();
  expect(fireEvent.wheel(grip, { deltaY: 100 })).toBe(false);
  expect(grip).toHaveAttribute('aria-valuetext', '140%');
  expect(localStorage.getItem(setting)).toBe('140');
  viewport(320, 380);
  expect(grip).toHaveAttribute('aria-valuetext', '110%');
  viewport(1280, 720);
  expect(grip).toHaveAttribute('aria-valuetext', '140%');
  expect(fireEvent.wheel(grip, { deltaY: -100 })).toBe(false);
  expect(grip).toHaveAttribute('aria-valuetext', '145%');
  grip.focus();
  await userEvent.setup().keyboard('{Home}');
  expect(fireEvent.wheel(grip, { deltaY: 100 })).toBe(true);
  expect(grip).toHaveAttribute('aria-valuetext', '100%');
});
