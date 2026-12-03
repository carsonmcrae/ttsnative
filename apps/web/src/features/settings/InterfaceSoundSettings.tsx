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
import { Field, Select, Switch } from '@/components/ui/Field';
import { Slider } from '@/components/ui/Slider';
import {
  previewInterfaceSound,
  saveInterfaceSoundSettings,
  useInterfaceSoundSettings,
} from '@/lib/interfaceSounds';

const CUE_PREVIEWS = {
  action: 'Button click',
  navigation: 'Navigation',
  toggle: 'Toggle',
  menu: 'Menu',
  play: 'Play',
  pause: 'Pause',
  success: 'Success',
  failure: 'Error',
  trash: 'Delete',
} as const;

export function InterfaceSoundSettings() {
  const settings = useInterfaceSoundSettings();
  const [cue, setCue] = useState<keyof typeof CUE_PREVIEWS>('action');
  return (
    <div className="mt-5 grid gap-4 border-t border-line pt-5" data-interface-sound="off">
      <Switch
        label="Interface sounds"
        description="Play short sounds for controls and action results on this device."
        checked={settings.enabled}
        onCheckedChange={(enabled) => saveInterfaceSoundSettings({ ...settings, enabled })}
      />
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
