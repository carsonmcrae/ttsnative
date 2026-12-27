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
import {
  playInterfaceCue,
  setInterfaceCueVolume,
  stopInterfaceCues,
  type InterfaceCue,
  type InterfaceCueOptions,
} from './interfaceCueAudio';

export const INTERFACE_SOUNDS_KEY = 'ltts.interfaceSounds';
export const INTERFACE_SOUND_MODES = ['off', 'minimal', 'full'] as const;
export type InterfaceSoundMode = (typeof INTERFACE_SOUND_MODES)[number];

interface InterfaceSoundSettings {
  mode: InterfaceSoundMode;
  volume: number;
}

const DEFAULTS: InterfaceSoundSettings = { mode: 'off', volume: 40 };

function isMode(value: unknown): value is InterfaceSoundMode {
  return (INTERFACE_SOUND_MODES as readonly unknown[]).includes(value);
}

export function decodeInterfaceSoundSettings(value: unknown): InterfaceSoundSettings {
  if (!value || typeof value !== 'object') return DEFAULTS;
  let mode: InterfaceSoundMode = 'off';
  if ('mode' in value) {
    if (isMode(value.mode)) mode = value.mode;
  } else if ('enabled' in value && value.enabled === true) mode = 'full';
  return {
    mode,
    volume:
      'volume' in value && typeof value.volume === 'number'
        ? clampVolume(value.volume)
        : DEFAULTS.volume,
  };
}

export function useInterfaceSoundSettings() {
  return useAppearanceSetting(INTERFACE_SOUNDS_KEY, decodeInterfaceSoundSettings);
}

export function saveInterfaceSoundSettings(settings: InterfaceSoundSettings): void {
  const old = decodeInterfaceSoundSettings(readAppearanceSetting(INTERFACE_SOUNDS_KEY));
  saveAppearanceSetting(INTERFACE_SOUNDS_KEY, settings);
  if (old.mode !== 'off' && settings.mode === 'off') stopInterfaceCues();
  else setInterfaceCueVolume(settings.volume);
}

export function resetInterfaceSounds(): void {
  saveInterfaceSoundSettings(DEFAULTS);
}

export function playInterfaceSound(
  cue: InterfaceCue,
  userGesture = false,
  options?: Pick<InterfaceCueOptions, 'outcome'>,
): void {
  if (document.hidden) return;
  const { mode, volume } = decodeInterfaceSoundSettings(
    readAppearanceSetting(INTERFACE_SOUNDS_KEY),
  );
  if (mode === 'full' || (mode === 'minimal' && ['success', 'failure', 'trash'].includes(cue)))
    playInterfaceCue(cue, volume, userGesture, options);
}

export function previewInterfaceSound(cue: InterfaceCue, volume: number, event: MouseEvent): void {
  if (event.isTrusted) playInterfaceCue(cue, volume, true, { previewOnly: true });
}
