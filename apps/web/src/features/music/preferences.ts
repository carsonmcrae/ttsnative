// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Remember the background music switch, chosen track and volume on this device.
 * Scope: Default to off, the first track and 10 %. Only the track and volume travel in a backup.
 * Does NOT belong: Applying the choice (session.ts) or the controls (MusicChannel).
 */
import { clampVolume, readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';

export interface MusicChoice {
  trackId: string;
  /** 0–100 %. */
  volume: number;
}

const DEFAULT_MUSIC_VOLUME = 10;
const STORAGE_KEY = 'ltts.music';
// Keep opt-in independent of track selection, presets and restored device preferences.
const ENABLED_KEY = 'ltts.musicEnabled';

export function readMusicEnabled(): boolean {
  return readDeviceSetting(ENABLED_KEY) === true;
}

/** Removing the opt-in can still succeed when the browser's storage quota is full. */
export function saveMusicEnabled(enabled: boolean): boolean {
  try {
    if (enabled) localStorage.setItem(ENABLED_KEY, 'true');
    else localStorage.removeItem(ENABLED_KEY);
    return localStorage.getItem(ENABLED_KEY) === (enabled ? 'true' : null);
  } catch {
    return false;
  }
}

/** The saved choice, keeping only a track that still exists and a usable volume. */
export function readMusicChoice(trackIds: readonly string[]): MusicChoice {
  const saved = readDeviceSetting(STORAGE_KEY);
  const { trackId, volume } = (saved && typeof saved === 'object' ? saved : {}) as Partial<
    Record<keyof MusicChoice, unknown>
  >;
  return {
    trackId:
      typeof trackId === 'string' && trackIds.includes(trackId) ? trackId : (trackIds[0] ?? ''),
    volume: typeof volume === 'number' ? clampVolume(volume) : DEFAULT_MUSIC_VOLUME,
  };
}

export function saveMusicChoice(choice: MusicChoice): void {
  saveDeviceSetting(STORAGE_KEY, choice);
}
