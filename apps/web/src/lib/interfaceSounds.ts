// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Store the optional interface sound preference on this device.
 * Scope: Default-off settings, explicit preview, and dispatch of interface feedback.
 * Does NOT belong: Narration, document effects, or soundtrack playback.
 */
import {
  readAppearanceSetting,
  saveAppearanceSetting,
  useAppearanceSetting,
} from './appearanceSetting';
import { clampVolume } from './deviceSettings';
import { playInterfaceCue, stopInterfaceCues, type InterfaceCue } from './interfaceCueAudio';

export const INTERFACE_SOUNDS_KEY = 'ltts.interfaceSounds';

interface InterfaceSoundSettings {
  enabled: boolean;
  volume: number;
}

const DEFAULTS: InterfaceSoundSettings = { enabled: false, volume: 40 };

function decode(value: unknown): InterfaceSoundSettings {
  if (!value || typeof value !== 'object') return DEFAULTS;
  return {
    enabled: 'enabled' in value && value.enabled === true,
    volume:
      'volume' in value && typeof value.volume === 'number'
        ? clampVolume(value.volume)
        : DEFAULTS.volume,
  };
}

export function useInterfaceSoundSettings() {
  return useAppearanceSetting(INTERFACE_SOUNDS_KEY, decode);
}

export function saveInterfaceSoundSettings(settings: InterfaceSoundSettings): void {
  saveAppearanceSetting(INTERFACE_SOUNDS_KEY, settings);
  if (!settings.enabled || settings.volume === 0) stopInterfaceCues();
}

export function resetInterfaceSounds(): void {
  saveInterfaceSoundSettings(DEFAULTS);
}

export function playInterfaceSound(cue: InterfaceCue, userGesture = false): void {
  const { enabled, volume } = decode(readAppearanceSetting(INTERFACE_SOUNDS_KEY));
  if (enabled) playInterfaceCue(cue, volume, userGesture);
}

export function afterInterfaceSound(cue: InterfaceCue, action: () => void): () => void {
  return () => {
    playInterfaceSound(cue);
    action();
  };
}

export function previewInterfaceSound(cue: InterfaceCue, volume: number, event: MouseEvent): void {
  if (event.isTrusted) playInterfaceCue(cue, volume, true);
}
