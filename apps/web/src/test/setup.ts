// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Global Vitest setup for DOM tests.
 * Scope: jest-dom matchers, automatic cleanup (including local storage), and jsdom gaps the app relies on (matchMedia,
 *   object URLs, scrollIntoView, HTMLMediaElement play/pause).
 * Does NOT belong: Per-test fixtures (src/test/render.tsx).
 */
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// jsdom computes animation names but cannot run animations or dispatch their completion events.
// Exercise overlay exit behavior without animation here. Playwright runs with the real styles.
const animationStyles = document.createElement('style');
animationStyles.textContent = '* { animation-name: none !important; }';
document.head.append(animationStyles);

afterEach(() => {
  cleanup();
  localStorage.clear();
});

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }),
});

URL.createObjectURL = vi.fn(() => 'blob:mock');
URL.revokeObjectURL = vi.fn();
Element.prototype.scrollIntoView = vi.fn();
window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
window.HTMLMediaElement.prototype.pause = vi.fn();
window.HTMLMediaElement.prototype.load = vi.fn();

(globalThis as unknown as { __APP_VERSION__: string }).__APP_VERSION__ = 'test';

// Radix primitives (Slider) measure elements with ResizeObserver, which jsdom lacks.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

// jsdom's Blob/File lack arrayBuffer(), which every supported browser implements.
if (!('arrayBuffer' in Blob.prototype)) {
  Object.defineProperty(Blob.prototype, 'arrayBuffer', {
    value(this: Blob) {
      return new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = () => reject(reader.error ?? new Error('read failed'));
        reader.readAsArrayBuffer(this);
      });
    },
  });
}
