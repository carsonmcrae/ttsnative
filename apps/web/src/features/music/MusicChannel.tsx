// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The background-music channel of the audio mixer.
 * Scope: Turn music on or off on this device, see what it is doing, set its volume (separate
 *   from the narration's), see the chosen track and open the library, and read why a track couldn't
 *   play. Renders nothing in a build without tracks.
 * Does NOT belong: The mixer panel (MixerMenu), the library (MusicLibrary) or when music plays
 *   (session.ts).
 */
import { ListMusic } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { SwitchControl } from '@/components/ui/Field';
import { VolumeControl } from '@/features/mixer/VolumeControl';
import { usePlayer } from '@/features/player/PlayerProvider';
import { reportError } from '@/lib/errorReports';
import { formatClock } from '@/lib/format';
import { categoryLabel, TRACKS } from './library';
import { useMusic } from './MusicProvider';
import type { MusicState } from './session';

function statusText(state: MusicState, narrating: boolean, title: string): string {
  if (state.error?.blocked) return 'Waiting for permission to play music.';
  if (!state.enabled) {
    return state.error
      ? 'Music is off. Turn it on to retry or choose another track.'
      : 'Off. Turn it on to play music under the narration.';
  }
  if (state.loadingId === state.trackId) return `Loading “${title}”…`;
  return narrating ? 'Playing under the narration.' : 'Starts when the narration plays.';
}

export function MusicChannel({ onBrowse }: Readonly<{ onBrowse: () => void }>) {
  const { music, state } = useMusic();
  const player = usePlayer().state;
  const statusId = useId();
  const track = TRACKS.find((entry) => entry.id === state.trackId);
  if (!track) return null;
  const narrating = player.status === 'playing' || player.status === 'loading';
  return (
    <div className="flex flex-col gap-2.5 border-t border-line pt-3.5">
      <VolumeControl
        name="Background music"
        label="Music volume"
        value={state.volume}
        onChange={(value) => music.setVolume(value)}
        action={
          <SwitchControl
            checked={state.enabled}
            onCheckedChange={(enabled) => music.setEnabled(enabled)}
            label="Background music"
            describedBy={statusId}
          />
        }
      />
      <p id={statusId} className="text-[13px] leading-snug text-muted">
        <span>{statusText(state, narrating, state.assignedTitle ?? track.title)}</span>{' '}
        <span role="status">
          {state.saveFailed
            ? 'Couldn’t save this change. It applies for now. Check the switch after reopening the app.'
            : 'This device remembers the switch across books and app restarts.'}
        </span>
      </p>
      <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-line px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{state.assignedTitle ?? track.title}</p>
          <p className="text-xs text-muted">
            {state.assignedTitle
              ? 'Assigned imported music'
              : `${categoryLabel(track.category)} · ${formatClock(track.durationSeconds)}`}
          </p>
        </div>
        <Button size="sm" icon={<ListMusic size={15} />} onClick={onBrowse}>
          Browse
        </Button>
      </div>
      {state.error ? (
        <div role="alert" className="text-[13px] font-medium text-danger">
          <p>{state.error.message}</p>
          <ErrorReference report={reportError(state.error, 'runtime', 'music_playback_failed')} />
        </div>
      ) : null}
    </div>
  );
}
