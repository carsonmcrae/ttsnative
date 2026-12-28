// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Control narration on the phone or through the system player.
 * Scope: Explicit lock-screen opt-in and current session controls for Light and Pro.
 * Does NOT belong: Owning native audio resources or sending content to a remote service.
 */

import { Headphones, Play, Pause, SkipBack, SkipForward, Square } from 'lucide-react';
import type { useReader } from './useReader';
import { queueLimit } from './useNarration';

type Props = { state: ReturnType<typeof useReader> };

function PlaybackButton({ state }: Props) {
  const { d, current, playAt, index } = state;
  function toggle() {
    if (d.starting) d.stop();
    else if (d.queued) d.transport(d.playing ? 'pause' : 'resume');
    else if (d.playing) d.stop();
    else playAt(index, true);
  }
  const title = d.playing ? 'Pause' : d.queued ? 'Resume' : 'Read aloud';
  return (
    <button className="primary" disabled={!current || d.importing} onClick={toggle}>
      {d.playing ? <Pause /> : <Play />}
      {d.starting && d.queued ? 'Cancel' : title}
    </button>
  );
}

export function PlaybackControls({ state }: Props) {
  const { d, index, rows, playAt } = state;
  function skip(by: -1 | 1) {
    if (d.queued) d.transport(by < 0 ? 'previous' : 'next');
    else playAt(index + by, d.playing);
  }
  const tooLong = rows.length > queueLimit;
  return (
    <>
      <div className="transport">
        <button
          aria-label="Previous passage"
          disabled={!index || d.importing}
          onClick={() => skip(-1)}
        >
          <SkipBack />
        </button>
        <PlaybackButton state={state} />
        <button
          aria-label="Next passage"
          disabled={index + 1 >= rows.length || d.importing}
          onClick={() => skip(1)}
        >
          <SkipForward />
        </button>
        {d.queued && (
          <button onClick={d.stop} aria-label="Stop playback" title="Stop playback">
            <Square size={19} fill="currentColor" />
          </button>
        )}
      </div>
      <div className="background">
        <button
          type="button"
          role="switch"
          aria-checked={d.background}
          aria-describedby="background-help"
          onClick={() => d.toggleBackground(rows, index, state.remaining())}
          disabled={d.importing || (tooLong && !d.background)}
        >
          <Headphones aria-hidden="true" />
          Background playback
          <span aria-hidden="true" />
        </button>
        <small id="background-help">
          {tooLong
            ? 'Use foreground playback for books over 20,000 passages.'
            : d.background
              ? 'Use lock-screen controls. Only passage numbers appear there.'
              : 'Keep reading when you lock your phone or switch apps.'}
        </small>
      </div>
    </>
  );
}
