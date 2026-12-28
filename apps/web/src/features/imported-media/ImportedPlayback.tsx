// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Stream assigned audio while narration plays.
 * Scope: Follow document and section identity, mixer volume and explicit channel switches.
 * Does NOT belong: Playing bundled tracks or changing the stored arrangement.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { StatusRegion } from '@/components/ui/Feedback';
import { useMusic } from '@/features/music/MusicProvider';
import { usePlayer } from '@/features/player/PlayerProvider';
import { ramp } from '@/lib/audio/webAudio';
import { audioUrl, type ImportedMedia, useAssignedMedia } from './queries';

interface ChannelProps {
  documentId: string;
  item: ImportedMedia;
  volume: number;
  playing: boolean;
}

function Stream({ item, volume, playing, documentId }: Readonly<ChannelProps>) {
  const { controller } = usePlayer();
  const element = useRef<HTMLAudioElement>(null);
  const graph = useRef<{ context: AudioContext; gain: GainNode } | null>(null);
  const [failed, setFailed] = useState(false);
  const url = audioUrl(item, documentId);
  useEffect(
    () =>
      controller.onPlayRequest(() => {
        const context = graph.current?.context;
        if (context?.state === 'suspended') void context.resume().catch(() => undefined);
      }),
    [controller],
  );
  // An AudioContext gain keeps the imported item's level independent of a phone's hardware volume.
  useEffect(() => {
    if (!item.available) return;
    const audio = new Audio();
    audio.preload = 'none';
    audio.src = url;
    audio.onerror = () => setFailed(true);
    element.current = audio;
    let context: AudioContext | undefined;
    try {
      context = new AudioContext({ latencyHint: 'playback' });
      const gain = context.createGain();
      gain.gain.value = 0;
      context.createMediaElementSource(audio).connect(gain).connect(context.destination);
      graph.current = { context, gain };
    } catch {
      queueMicrotask(() => setFailed(true));
    }
    return () => {
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      graph.current = null;
      void context?.close().catch(() => undefined);
    };
  }, [item.available, url]);

  useEffect(() => {
    const audio = element.current;
    const current = graph.current;
    if (!audio || !current) return;
    let cancelled = false;
    audio.loop = item.loop;
    if (playing && !audio.ended) {
      if (audio.paused) current.gain.gain.setValueAtTime(0, current.context.currentTime);
      ramp(
        current.gain.gain,
        current.context.currentTime,
        (volume * item.volume) / 10_000,
        item.fadeMs / 1000,
      );
      void Promise.all([current.context.resume(), audio.play()]).catch(() => {
        if (!cancelled) setFailed(true);
      });
    } else {
      audio.pause();
    }
    return () => {
      cancelled = true;
    };
  }, [playing, item.volume, item.fadeMs, item.available, item.loop, volume, url]);

  return (
    <>
      {failed || !item.available ? (
        <div className="text-sm text-danger">
          <StatusRegion>
            Couldn’t play “{item.name}”. Check the managed copy in Music & sound effects on the
            host.
          </StatusRegion>
          <ErrorReference />
        </div>
      ) : null}
    </>
  );
}

export function ImportedPlayback({
  effectsEnabled,
  effectsVolume,
}: Readonly<{
  effectsEnabled: boolean;
  effectsVolume: number;
}>) {
  const { state: player, controller } = usePlayer();
  const { music, state } = useMusic();
  const documentId = player.document?.id;
  const section = controller.sectionAt(player.segmentIndex)?.index;
  const assigned = useAssignedMedia(documentId, section);
  const title = assigned.music?.name ?? null;
  const resolved = assigned.isLoading ? null : (documentId ?? null);
  useLayoutEffect(() => {
    music.setAssignment(resolved, title);
  }, [music, resolved, title]);
  useLayoutEffect(() => () => music.setAssignment(null, null), [music]);
  if (!documentId) return null;
  const playing = player.status === 'playing' || player.status === 'loading';
  return (
    <>
      {state.enabled && !state.previewId && assigned.music ? (
        <Stream
          key={`${documentId}-music-${assigned.musicScope}-${assigned.music.id}-${assigned.music.revision}`}
          item={assigned.music}
          documentId={documentId}
          volume={state.volume}
          playing={playing}
        />
      ) : null}
      {effectsEnabled && assigned.effect ? (
        <Stream
          key={`${documentId}-effect-${assigned.effectScope}-${assigned.effect.id}-${assigned.effect.revision}`}
          item={assigned.effect}
          documentId={documentId}
          volume={effectsVolume}
          playing={playing}
        />
      ) : null}
    </>
  );
}
