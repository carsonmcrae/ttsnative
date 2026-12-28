// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Decide when background music plays, following the narration player from outside.
 * Scope: Keep the listener's switch across books, pause and finish in sync with narration, and
 *   give assigned music priority over bundled tracks. Previews last up to 20 seconds.
 * Does NOT belong: Web Audio (engine.ts), the narration state machine (controller.ts) or UI.
 */
import type { PlaybackController, PlayerState } from '@/features/player/controller';
import type { PlayerSource } from '@/features/player/follow';
import { followPlayer } from '@/features/player/follow';
import type { EngineEvents, MusicFailure, MusicTarget } from './engine';
import type { MusicTrack } from './library';
import { clampVolume } from '@/lib/deviceSettings';
import type { MusicChoice } from './preferences';

export interface MusicEngineLike {
  unlock(): void;
  play(target: MusicTarget | null, fade: number): void;
  setVolume(volume: number): void;
  dispose(): void;
}

export interface MusicState {
  /** The device's music switch, independent of whether the player is speaking. */
  enabled: boolean;
  saveFailed: boolean;
  trackId: string;
  assignedTitle?: string | null;
  /** 0–100 %. */
  volume: number;
  previewId: string | null;
  loadingId: string | null;
  error: { trackId: string; message: string; blocked?: boolean } | null;
}

export interface SessionDeps {
  player: PlayerSource & Pick<PlaybackController, 'onPlayRequest'>;
  tracks: readonly MusicTrack[];
  source: (track: MusicTrack) => Pick<MusicTarget, 'chunks' | 'edgeFrames'>;
  createEngine: (events: EngineEvents) => MusicEngineLike;
  choice: { read: () => MusicChoice; save: (choice: MusicChoice) => void };
  enabled: { read: () => boolean; save: (enabled: boolean) => boolean };
}

/** Seconds each kind of change takes: gentle, but quick to get out of the way of a pause. */
export const FADES = {
  on: 1.5,
  off: 1.2,
  pause: 0.4,
  resume: 1,
  change: 2,
  end: 2.5,
  preview: 0.6,
} as const;
export const PREVIEW_SECONDS = 20;

const narrating = (player: PlayerState) =>
  player.status === 'playing' || player.status === 'loading';

export class MusicSession {
  private state: MusicState;
  private readonly listeners = new Set<(state: MusicState) => void>();
  private readonly engine: MusicEngineLike;
  private documentId: string | null;
  private resolvedDocument: string | null = null;
  private lastStatus: PlayerState['status'];
  /** The track last handed to the engine (null: silence), so repeated player updates cost nothing. */
  private heard: string | null = null;
  private previewTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly deps: SessionDeps) {
    const choice = deps.choice.read();
    this.state = {
      ...choice,
      enabled: deps.tracks.length > 0 && deps.enabled.read(),
      saveFailed: false,
      previewId: null,
      loadingId: null,
      error: null,
    };
    const player = deps.player.getState();
    this.documentId = player.document?.id ?? null;
    this.lastStatus = player.status;
    this.engine = deps.createEngine({
      onLoading: (id) => this.set({ loadingId: id }),
      onError: (id, reason) => this.fail(id, reason),
    });
    this.engine.setVolume(choice.volume / 100);
  }

  /** Follow the narration player; the returned function silences the music and lets go of it. */
  attach(): () => void {
    const stopUnlock = this.deps.player.onPlayRequest(() => {
      if (this.state.error?.blocked) this.set({ error: null });
      const { enabled, trackId, assignedTitle } = this.state;
      if (enabled && !assignedTitle && this.track(trackId)) this.engine.unlock();
    });
    return followPlayer(
      this.deps.player,
      (player) => this.follow(player),
      () => {
        stopUnlock();
        clearTimeout(this.previewTimer);
        this.heard = null;
        this.set({ previewId: null });
        this.engine.dispose();
      },
    );
  }

  subscribe(listener: (state: MusicState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getState(): MusicState {
    return this.state;
  }

  setEnabled(enabled: boolean): void {
    if (enabled === this.state.enabled) return;
    this.set({ enabled, saveFailed: !this.deps.enabled.save(enabled), error: null });
    this.sync(enabled ? FADES.on : FADES.off);
  }

  /** A pending lookup must not briefly play the bundled track under an assigned recording. */
  setAssignment(documentId: string | null, title: string | null): void {
    if (this.resolvedDocument === documentId && (this.state.assignedTitle ?? null) === title)
      return;
    this.resolvedDocument = documentId;
    this.set({ assignedTitle: title });
    this.sync(FADES.change);
  }

  /** Choose the track (saved for next time); while music plays it crossfades to it. */
  selectTrack(trackId: string): void {
    if (trackId === this.state.trackId || !this.track(trackId)) return;
    this.set({ trackId, error: null });
    this.save();
    this.sync(FADES.change);
  }

  /** Music volume in % (saved for next time); the narration's volume is never touched. */
  setVolume(volume: number): void {
    const next = clampVolume(volume);
    if (next === this.state.volume) return;
    this.engine.setVolume(next / 100);
    this.set({ volume: next });
    this.save();
  }

  /** Hear a track for up to PREVIEW_SECONDS (null: stop); it doesn't turn music on. */
  preview(trackId: string | null): void {
    if (trackId !== null && !this.track(trackId)) return;
    clearTimeout(this.previewTimer);
    if (trackId !== null)
      this.previewTimer = setTimeout(() => this.preview(null), PREVIEW_SECONDS * 1000);
    this.set({ previewId: trackId, error: null });
    this.sync(FADES.preview);
  }

  private follow(player: PlayerState): void {
    const documentId = player.document?.id ?? null;
    const ended = player.status === 'ended' && this.lastStatus !== 'ended';
    this.lastStatus = player.status;
    if (documentId !== this.documentId || ended) {
      this.documentId = documentId;
      clearTimeout(this.previewTimer);
      if (this.state.previewId) this.set({ previewId: null });
      this.sync(ended ? FADES.end : FADES.off);
    } else {
      // The player reports a pause only when the listener (or a sleep timer, or an error) stops
      // the narration; moving between sentences stays 'playing' or 'loading'.
      this.sync(narrating(player) ? FADES.resume : FADES.pause);
    }
  }

  private target(): MusicTarget | null {
    if (this.state.error?.blocked) return null;
    const { previewId, enabled, trackId } = this.state;
    const id =
      previewId ??
      (enabled &&
      this.documentId &&
      this.documentId === this.resolvedDocument &&
      !this.state.assignedTitle &&
      narrating(this.deps.player.getState())
        ? trackId
        : null);
    const track = id === null ? undefined : this.track(id);
    return track ? { id: track.id, ...this.deps.source(track), resume: previewId === null } : null;
  }

  private sync(fade: number): void {
    const target = this.target();
    const id = target?.id ?? null;
    if (id === this.heard) return;
    this.heard = id;
    this.engine.play(target, fade);
  }

  private fail(trackId: string, reason: MusicFailure): void {
    clearTimeout(this.previewTimer);
    if (reason === 'blocked') {
      const message =
        'The browser blocked music. Pause and press Play to retry, or try the preview again.';
      this.set({ error: { trackId, message, blocked: true }, previewId: null });
      this.sync(0);
      return;
    }
    const title = this.track(trackId)?.title ?? 'this track';
    const message =
      reason === 'unavailable'
        ? 'Background music isn’t available in this browser.'
        : `Couldn’t play “${title}”. The narration carries on.`;
    // A failed preview gives way to the chosen track; a failed chosen track turns music off.
    const keepOn = reason === 'failed' && trackId !== this.state.trackId && this.state.enabled;
    // When the switch goes off, don't quietly turn a failed track back on after a restart.
    const saveFailed =
      this.state.enabled === keepOn ? this.state.saveFailed : !this.deps.enabled.save(false);
    this.set({ error: { trackId, message }, previewId: null, enabled: keepOn, saveFailed });
    this.sync(FADES.off);
  }

  private track(id: string): MusicTrack | undefined {
    return this.deps.tracks.find((track) => track.id === id);
  }

  private save(): void {
    this.deps.choice.save({ trackId: this.state.trackId, volume: this.state.volume });
  }

  private set(patch: Partial<MusicState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener(this.state);
  }
}
