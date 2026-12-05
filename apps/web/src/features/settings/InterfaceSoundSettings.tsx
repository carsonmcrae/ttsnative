// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Set and preview device-local interface sounds.
 * Scope: Opt-in, volume and an explicit audition of the cue the user picks.
 * Does NOT belong: Music, document sound effects or narration volume.
 */
import { Volume2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Select } from '@/components/ui/Field';
import { Slider } from '@/components/ui/Slider';
import type { InterfaceCue } from '@/lib/interfaceCueAudio';
import {
  previewInterfaceSound,
  saveInterfaceSoundSettings,
  useInterfaceSoundSettings,
  type InterfaceSoundMode,
} from '@/lib/interfaceSounds';

const CUE_PREVIEWS = {
  action: 'Button click',
  primary: 'Primary action',
  quiet: 'Quiet button',
  navigation: 'Navigation',
  toggle: 'Toggle',
  menu: 'Menu',
  caution: 'Caution',
  play: 'Play',
  pause: 'Pause',
  success: 'Success',
  failure: 'Error',
  trash: 'Delete',
} satisfies Record<InterfaceCue, string>;

const MODE_HINT: Record<InterfaceSoundMode, string> = {
  off: 'Sounds play only when you preview them.',
  minimal: 'Hear completed actions, errors and confirmed deletions.',
  full: 'Hear controls, navigation and action results.',
};

export function InterfaceSoundSettings() {
  const settings = useInterfaceSoundSettings();
  const [cue, setCue] = useState<keyof typeof CUE_PREVIEWS>('action');
  return (
    <div className="mt-5 grid gap-4 border-t border-line pt-5" data-interface-sound="off">
      <Field label="Interface sounds" hint={MODE_HINT[settings.mode]}>
        {({ id, describedBy }) => (
          <Select
            id={id}
            aria-describedby={describedBy}
            value={settings.mode}
            onChange={(event) =>
              saveInterfaceSoundSettings({
                ...settings,
                mode: event.target.value as InterfaceSoundMode,
              })
            }
          >
            <option value="off">Off</option>
            <option value="minimal">Minimal</option>
            <option value="full">Full</option>
          </Select>
        )}
      </Field>
      <div className="grid gap-1.5 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">Interface sound volume</span>
          <span className="text-muted tabular-nums">{settings.volume}%</span>
        </div>
        <Slider
          label="Interface sound volume"
          min={0}
          max={100}
          value={settings.volume}
          valueText={(value) => `${value}%`}
          onChange={(volume) => saveInterfaceSoundSettings({ ...settings, volume })}
        />
        <p className="text-[13px] text-muted">
          Uses your device’s sound output and mute. Narration volume is separate.
        </p>
      </div>
      <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Field label="Sound to preview">
          {({ id }) => (
            <Select
              id={id}
              value={cue}
              onChange={(event) => setCue(event.target.value as keyof typeof CUE_PREVIEWS)}
            >
              {Object.entries(CUE_PREVIEWS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button
          icon={<Volume2 size={16} aria-hidden="true" />}
          disabled={settings.volume === 0}
          onClick={(event) => previewInterfaceSound(cue, settings.volume, event.nativeEvent)}
        >
          Preview sound
        </Button>
      </div>
    </div>
  );
}
