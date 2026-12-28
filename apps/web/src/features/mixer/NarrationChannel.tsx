// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Share the narration level between Simple TTS and the Library mixer.
 * Scope: Adjust the live player, save the device setting and explain hardware-only volume.
 * Does NOT belong: Applying the level to individual media elements or changing exported audio.
 */
import { useState } from 'react';
import { usePlayer } from '@/features/player/PlayerProvider';
import { narrationVolumeAdjustable, saveNarrationVolume } from './narration';
import { VolumeControl } from './VolumeControl';

const DEVICE_SETS_LEVEL = 'This device sets the narration level with its own volume buttons.';

export function NarrationChannel() {
  const { controller, state } = usePlayer();
  const [adjustable] = useState(narrationVolumeAdjustable);
  return (
    <VolumeControl
      name="Narration"
      label="Narration volume"
      value={Math.round(state.volume * 100)}
      onChange={(value) => {
        controller.setVolume(value / 100);
        saveNarrationVolume(value);
      }}
      unavailable={adjustable ? undefined : DEVICE_SETS_LEVEL}
    />
  );
}
