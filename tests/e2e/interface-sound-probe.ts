// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Identify the audio cues emitted by a real browser.
 * Scope: Sample fingerprints and native ended events without replacing audio playback.
 * Does NOT belong: Human listening or narration sample comparison.
 */
import { expect, type Page } from '@playwright/test';

interface PlayedCue {
  fingerprint: string;
  ended: boolean;
}

const PROBE = 'ttsTestInterfaceSounds';

export function interfaceSoundMode(page: Page) {
  return page.getByRole('combobox', { name: 'Interface sounds', exact: true });
}

export async function watchCues(page: Page) {
  await page.addInitScript((key) => {
    const played: PlayedCue[] = [];
    Reflect.set(window, key, played);
    const nativeStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (
      this: AudioBufferSourceNode,
      ...args: Parameters<typeof nativeStart>
    ) {
      nativeStart.apply(this, args);
      if (!this.buffer) return;
      const samples = this.buffer.getChannelData(0);
      let hash = 0;
      for (let offset = 0; offset < samples.length; offset += 19) {
        hash = Math.imul(hash ^ Math.round(samples[offset]! * 32768), 16777619);
      }
      const cue = { fingerprint: `${samples.length}:${hash}`, ended: false };
      played.push(cue);
      this.addEventListener('ended', () => (cue.ended = true), { once: true });
    };
  }, PROBE);
}

export function playedCues(page: Page): Promise<PlayedCue[]> {
  return page.evaluate((key) => Reflect.get(window, key) as PlayedCue[], PROBE);
}

export async function previewCue(page: Page, name: string): Promise<string> {
  const count = (await playedCues(page)).length;
  await page.getByLabel('Sound to preview').selectOption({ label: name });
  await page.getByRole('button', { name: 'Preview sound' }).click();
  await expect.poll(async () => (await playedCues(page))[count]?.ended).toBe(true);
  return (await playedCues(page))[count]!.fingerprint;
}
