// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify preset migration, gating and persistence for interface sounds.
 * Scope: Stored preferences, cue filtering, device volume and explicit previews.
 * Does NOT belong: Cue rendering, browser autoplay, or backup file parsing.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { playInterfaceCue, setInterfaceCueVolume, stopInterfaceCues } from './interfaceCueAudio';
import {
  decodeInterfaceSoundSettings,
  INTERFACE_SOUNDS_KEY,
  playInterfaceSound,
  previewInterfaceSound,
  resetInterfaceSounds,
  saveInterfaceSoundSettings,
} from './interfaceSounds';

vi.mock('./interfaceCueAudio', () => ({
  playInterfaceCue: vi.fn(),
  setInterfaceCueVolume: vi.fn(),
  stopInterfaceCues: vi.fn(),
}));

afterEach(() => {
  localStorage.removeItem(INTERFACE_SOUNDS_KEY);
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('reads old booleans as Full or Off, preserves volume, and defaults to silence', () => {
  expect(decodeInterfaceSoundSettings(undefined)).toEqual({ mode: 'off', volume: 40 });
  expect(decodeInterfaceSoundSettings({ mode: 'full' })).toEqual({ mode: 'full', volume: 40 });
  expect(decodeInterfaceSoundSettings({ enabled: true, volume: 27 })).toEqual({
    mode: 'full',
    volume: 27,
  });
  expect(decodeInterfaceSoundSettings({ enabled: false, volume: 0 })).toEqual({
    mode: 'off',
    volume: 0,
  });
  expect(decodeInterfaceSoundSettings({ mode: 'minimal', volume: 63 })).toEqual({
    mode: 'minimal',
    volume: 63,
  });
  expect(decodeInterfaceSoundSettings({ mode: 'unknown', enabled: true, volume: 105 })).toEqual({
    mode: 'off',
    volume: 100,
  });
});

it('keeps only terminal outcomes in Minimal, and lets explicit previews play in Off', () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  playInterfaceSound('success');
  expect(playInterfaceCue).not.toHaveBeenCalled();
  previewInterfaceSound('menu', 20, new MouseEvent('click'));
  expect(playInterfaceCue).not.toHaveBeenCalled();
  previewInterfaceSound('menu', 20, { isTrusted: true } as MouseEvent);
  expect(playInterfaceCue).toHaveBeenCalledExactlyOnceWith('menu', 20, true, { previewOnly: true });
  vi.mocked(playInterfaceCue).mockClear();

  saveInterfaceSoundSettings({ mode: 'minimal', volume: 32 });
  playInterfaceSound('menu');
  playInterfaceSound('play', false, { outcome: true });
  expect(playInterfaceCue).not.toHaveBeenCalled();
  for (const cue of ['success', 'failure', 'trash'] as const) playInterfaceSound(cue);
  expect(vi.mocked(playInterfaceCue).mock.calls.map(([cue]) => cue)).toEqual([
    'success',
    'failure',
    'trash',
  ]);

  saveInterfaceSoundSettings({ mode: 'full', volume: 36 });
  playInterfaceSound('navigation');
  expect(playInterfaceCue).toHaveBeenLastCalledWith('navigation', 36, false, undefined);
  hidden.mockReturnValue(true);
  playInterfaceSound('failure');
  expect(playInterfaceCue).toHaveBeenCalledTimes(4);
});

it('updates queued volume without rearming and resets to Off at the original volume', () => {
  saveInterfaceSoundSettings({ mode: 'minimal', volume: 23 });
  saveInterfaceSoundSettings({ mode: 'minimal', volume: 0 });
  expect(setInterfaceCueVolume).toHaveBeenNthCalledWith(1, 23);
  expect(setInterfaceCueVolume).toHaveBeenNthCalledWith(2, 0);
  resetInterfaceSounds();
  expect(stopInterfaceCues).toHaveBeenCalledOnce();
  expect(JSON.parse(localStorage.getItem(INTERFACE_SOUNDS_KEY)!)).toEqual({
    mode: 'off',
    volume: 40,
  });
});
