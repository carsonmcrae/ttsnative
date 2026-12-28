// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for the background-music choice remembered on this device.
 * Scope: Defaults, a saved track and volume, strict local opt-in and storage failures.
 * Does NOT belong: Applying the choice (session.test.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  readMusicChoice,
  readMusicEnabled,
  saveMusicChoice,
  saveMusicEnabled,
} from './preferences';

const IDS = ['rain', 'dusk'];

afterEach(() => localStorage.clear());

describe('music preferences', () => {
  it('requires an explicit local opt-in, independent of old track settings', () => {
    localStorage.setItem(
      'ltts.music',
      JSON.stringify({ trackId: 'dusk', volume: 35, enabled: true }),
    );
    expect(readMusicEnabled()).toBe(false);
    for (const value of ['false', '1', '"true"', 'null', '{broken', '{"enabled":true}']) {
      localStorage.setItem('ltts.musicEnabled', value);
      expect(readMusicEnabled()).toBe(false);
    }
    expect(saveMusicEnabled(true)).toBe(true);
    expect(readMusicEnabled()).toBe(true);
    saveMusicChoice({ trackId: 'rain', volume: 42 });
    expect(readMusicEnabled()).toBe(true);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Full');
    });
    expect(saveMusicEnabled(false)).toBe(true);
    expect(readMusicEnabled()).toBe(false);
    expect(saveMusicEnabled(true)).toBe(false);
  });

  it('fails closed if the device is unreadable and reports silent write refusals', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {});
    expect(saveMusicEnabled(true)).toBe(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Blocked');
    });
    expect(readMusicEnabled()).toBe(false);
    expect(saveMusicEnabled(false)).toBe(false);
  });
  it('defaults to the first track at 10 %', () => {
    expect(readMusicChoice(IDS)).toEqual({ trackId: 'rain', volume: 10 });
    expect(readMusicChoice([])).toEqual({ trackId: '', volume: 10 });
  });

  it('remembers the track and volume, and nothing else', () => {
    saveMusicChoice({ trackId: 'dusk', volume: 35 });
    expect(JSON.parse(localStorage.getItem('ltts.music') ?? '')).toEqual({
      trackId: 'dusk',
      volume: 35,
    });
    expect(readMusicChoice(IDS)).toEqual({ trackId: 'dusk', volume: 35 });
  });

  it('ignores a track that no longer exists and bad values', () => {
    localStorage.setItem('ltts.music', JSON.stringify({ trackId: 'gone', volume: 250 }));
    expect(readMusicChoice(IDS)).toEqual({ trackId: 'rain', volume: 100 });
    localStorage.setItem('ltts.music', JSON.stringify({ trackId: 3, volume: '50', enabled: true }));
    expect(readMusicChoice(IDS)).toEqual({ trackId: 'rain', volume: 10 });
    localStorage.setItem('ltts.music', JSON.stringify('dusk'));
    expect(readMusicChoice(IDS)).toEqual({ trackId: 'rain', volume: 10 });
  });
});
