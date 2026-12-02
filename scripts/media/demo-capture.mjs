// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Capture the media events a recording actually plays.
 * Scope: Install the shared recorder, track events, and fetch the first copy of each played clip.
 * Does NOT belong: Interaction scripts, encoding, or choosing which media URLs are allowed.
 */
import path from 'node:path';
import { repoRoot } from '../lib/paths.mjs';

/** @typedef {import('./demo-assemble.mjs').MediaEvent} MediaEvent */

/**
 * @param {import('@playwright/test').BrowserContext} context
 * @param {(src: string) => Promise<Buffer>} readClip
 * @param {(event: MediaEvent) => void} [onEvent]
 */
export async function captureMedia(context, readClip, onEvent) {
  await context.addInitScript({ path: path.join(repoRoot, 'scripts', 'media', 'demo-page.js') });
  const page = await context.newPage();
  /** @type {MediaEvent[]} */
  const media = [];
  /** @type {Map<string, Promise<Buffer>>} */
  const clips = new Map();
  await page.exposeFunction('__demoMedia', (/** @type {MediaEvent} */ event) => {
    onEvent?.(event);
    media.push(event);
    if (event.type !== 'playing' || clips.has(event.src)) return;
    const clip = readClip(event.src);
    clip.catch(() => undefined);
    clips.set(event.src, clip);
  });
  return { page, media, clips };
}
