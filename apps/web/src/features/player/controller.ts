// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Framework-free playback engine for continuous, progressive document narration.
 * Scope: Plays one segment (sentence) at a time through a single audio element, prefetches the next
 *   few segments at lower server priority, aborts work that's no longer needed, advances
 *   automatically, never plays (or prefetches) the document's skipped sentences, applies
 *   voice/pace/rate changes, stops for a sleep timer (after some minutes or at the end of the
 *   section, always between sentences), and persists reading progress. Every async step is guarded
 *   by a generation counter so rapid skipping can never play stale audio.
 * Does NOT belong: React bindings (PlayerProvider) or UI.
 */

import type { WordTime } from '@/lib/wordTiming';

type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

export interface PlayerDocument {
  id: string;
  title: string;
  segmentCount: number;
  estimatedSeconds: number;
  sections: readonly { index: number; title: string; startSegment: number; segmentCount: number }[];
  /** Sentences never read: page furniture the cleanup found, or skipped by hand (as exports do). */
  skipped?: ReadonlySet<number>;
}

export interface PlayerError {
  code: string;
  message: string;
}

/** Stop playing after a time, or when the section being read ends. */
export type SleepTimer = { kind: 'minutes'; endsAt: number } | { kind: 'section' };

export const SENTENCE_REPETITIONS = [1, 2, 3, 5] as const;
type SentenceRepetitions = (typeof SENTENCE_REPETITIONS)[number];

export interface PlayerState {
  document: PlayerDocument | null;
  segmentIndex: number;
  status: PlayerStatus;
  error: PlayerError | null;
  /** The media element refused automatic playback; an explicit Play action is needed. */
  autoplayBlocked?: boolean;
  voiceId: string;
  rate: number;
  pace: number;
  currentTime: number;
  duration: number;
  wordTimes?: readonly WordTime[] | undefined;
  sleep: SleepTimer | null;
  sentenceRepetitions: SentenceRepetitions;
  /** Narration loudness, 0–1 (the audio mixer's narration channel). */
  volume: number;
}

interface SegmentAudio {
  url: string;
  duration: number;
  wordTimes?: readonly WordTime[];
}

export interface MediaLike {
  src: string;
  currentTime: number;
  playbackRate: number;
  preservesPitch?: boolean;
  /** True once a sentence has played to its end. */
  readonly ended?: boolean;
  /** Narration loudness, 0–1 (some phones keep it at 1 and use the device volume). */
  volume?: number;
  play(): Promise<void>;
  pause(): void;
  removeAttribute(name: string): void;
  load(): void;
  addEventListener(
    type: 'ended' | 'timeupdate' | 'error' | 'pause' | 'play',
    listener: () => void,
  ): void;
}

export interface ControllerDeps {
  media: MediaLike;
  fetchSegment: (
    documentId: string,
    index: number,
    voiceId: string,
    pace: number,
    prefetch: boolean,
    signal: AbortSignal,
  ) => Promise<SegmentAudio>;
  saveProgress: (documentId: string, index: number, voiceId: string) => void;
  toError: (error: unknown) => PlayerError;
  /** The clock for sleep timers (milliseconds); defaults to Date.now. */
  now?: () => number;
}

const PREFETCH_AHEAD = 3;
const KEEP_BEHIND = 1;

interface CacheEntry {
  key: string;
  controller: AbortController;
  promise: Promise<SegmentAudio>;
  /** Set when the fetch failed, so a retry requests the audio again instead of reusing the error. */
  failed?: boolean;
}

type Listener = (state: PlayerState) => void;

export class PlaybackController {
  private state: PlayerState;
  private readonly listeners = new Set<Listener>();
  private readonly cache = new Map<number, CacheEntry>();
  private generation = 0;
  private completedPlays = 0;
  /** Cache key of the audio currently loaded into the media element. */
  private loadedKey: string | null = null;

  constructor(
    private readonly deps: ControllerDeps,
    initial: { voiceId: string; rate: number; pace: number },
  ) {
    this.state = {
      document: null,
      segmentIndex: 0,
      status: 'idle',
      error: null,
      autoplayBlocked: false,
      currentTime: 0,
      duration: 0,
      sleep: null,
      sentenceRepetitions: 1,
      volume: 1,
      ...initial,
    };
    deps.media.addEventListener('ended', () => this.onEnded());
    deps.media.addEventListener('timeupdate', () => {
      if (this.loadedKey !== null) this.set({ currentTime: deps.media.currentTime });
    });
    deps.media.addEventListener('pause', () => {
      // A sentence that plays to its end fires 'pause' just before 'ended': that is the narration
      // moving on to the next sentence, not the listener pausing.
      if (this.state.status === 'playing' && !deps.media.ended) this.set({ status: 'paused' });
    });
    deps.media.addEventListener('play', () => {
      if (this.state.status === 'paused') this.set({ status: 'playing', autoplayBlocked: false });
    });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getState(): PlayerState {
    return this.state;
  }

  private set(patch: Partial<PlayerState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener(this.state);
  }

  load(
    document: PlayerDocument,
    startIndex: number,
    autoplay: boolean,
    revised = false,
  ): Promise<void> {
    if (revised || this.state.document?.id !== document.id) this.clearCache();
    this.set({ document, error: null });
    return this.goTo(startIndex, autoplay);
  }

  async play(): Promise<void> {
    const { document, status, segmentIndex } = this.state;
    if (!document) return;
    if (status === 'ended') {
      await this.goTo(0, true);
      return;
    }
    if (status === 'error' || this.loadedKey !== this.key(segmentIndex)) {
      await this.goTo(segmentIndex, true);
      return;
    }
    await this.startMedia(this.generation);
  }

  pause(savePosition = true): void {
    this.deps.media.pause();
    if (this.state.status === 'playing' || this.state.status === 'loading')
      this.set({ status: 'paused' });
    if (savePosition) this.persist();
  }

  toggle(): Promise<void> {
    if (this.state.status === 'playing' || this.state.status === 'loading') {
      this.pause();
      return Promise.resolve();
    }
    return this.play();
  }

  next(): Promise<void> {
    return this.goTo(this.state.segmentIndex + 1, this.isActive(), 1);
  }

  previous(): Promise<void> {
    // Like music players: restart the sentence unless we're at its very beginning.
    const target =
      this.deps.media.currentTime > 2 ? this.state.segmentIndex : this.state.segmentIndex - 1;
    return this.goTo(target, this.isActive(), -1);
  }

  nextSection(): Promise<void> {
    const section = this.sectionAt(this.state.segmentIndex);
    const next = this.state.document?.sections.find((s) => s.index === (section?.index ?? -1) + 1);
    return next ? this.goTo(next.startSegment, this.isActive()) : Promise.resolve();
  }

  previousSection(): Promise<void> {
    const section = this.sectionAt(this.state.segmentIndex);
    if (!section) return Promise.resolve();
    const atStart = this.state.segmentIndex - section.startSegment < 2;
    const target = atStart
      ? this.state.document?.sections.find((s) => s.index === section.index - 1)
      : section;
    return this.goTo(target?.startSegment ?? 0, this.isActive());
  }

  seek(index: number): Promise<void> {
    return this.goTo(index, this.isActive());
  }

  setRate(rate: number): void {
    this.deps.media.playbackRate = rate;
    this.set({ rate });
  }

  /** Narration loudness, 0–1, on top of the device volume (background music has its own). */
  setVolume(volume: number): void {
    const level = Math.min(Math.max(volume, 0), 1);
    this.deps.media.volume = level;
    this.set({ volume: level });
  }

  setVoice(voiceId: string): Promise<void> {
    if (voiceId === this.state.voiceId) return Promise.resolve();
    this.set({ voiceId });
    return this.restartWithNewAudio();
  }

  setPace(pace: number): Promise<void> {
    if (pace === this.state.pace) return Promise.resolve();
    this.set({ pace });
    return this.restartWithNewAudio();
  }

  /** Stop after `minutes`, at the end of the section being read, or (null) not at all. */
  setSleepTimer(choice: number | 'section' | null): void {
    if (choice === null) this.set({ sleep: null });
    else if (choice === 'section') this.set({ sleep: { kind: 'section' } });
    else this.set({ sleep: { kind: 'minutes', endsAt: this.now() + choice * 60_000 } });
  }

  setSentenceRepetitions(sentenceRepetitions: SentenceRepetitions): void {
    this.completedPlays = 0;
    this.set({ sentenceRepetitions });
  }

  /** How sentences are read changed (their voice or effect): fetch the audio again from here. */
  refreshAudio(): Promise<void> {
    return this.restartWithNewAudio();
  }

  /** Take corrected sections for the loaded document (a chapter was renamed or moved). */
  refresh(document: PlayerDocument): void {
    if (this.state.document?.id === document.id) this.set({ document });
  }

  unload(): void {
    this.generation += 1;
    this.deps.media.pause();
    this.releaseAudio();
    this.set({
      document: null,
      status: 'idle',
      sleep: null,
      segmentIndex: 0,
      error: null,
      autoplayBlocked: false,
      currentTime: 0,
      duration: 0,
      wordTimes: undefined,
    });
  }

  sectionAt(index: number) {
    return this.state.document?.sections.find(
      (s) => index >= s.startSegment && index < s.startSegment + s.segmentCount,
    );
  }

  private isActive(): boolean {
    return this.state.status === 'playing' || this.state.status === 'loading';
  }

  private key(index: number): string {
    return `${index}|${this.state.voiceId}|${this.state.pace}`;
  }

  private restartWithNewAudio(): Promise<void> {
    this.loadedKey = null;
    this.clearCache();
    if (!this.state.document) return Promise.resolve();
    return this.goTo(this.state.segmentIndex, this.isActive());
  }

  private request(documentId: string, index: number, prefetch: boolean): CacheEntry {
    const key = this.key(index);
    const existing = this.cache.get(index);
    if (existing?.key === key && !existing.failed) return existing;
    if (existing) this.drop(index, existing);
    const controller = new AbortController();
    const entry: CacheEntry = {
      key,
      controller,
      promise: this.deps.fetchSegment(
        documentId,
        index,
        this.state.voiceId,
        this.state.pace,
        prefetch,
        controller.signal,
      ),
    };
    void entry.promise.catch(() => {
      entry.failed = true;
    });
    this.cache.set(index, entry);
    return entry;
  }

  private drop(index: number, entry: CacheEntry): void {
    this.cache.delete(index);
    entry.controller.abort();
  }

  private clearCache(): void {
    // Deleting the current entry while iterating a Map is safe: later entries are still visited.
    for (const [index, entry] of this.cache) this.drop(index, entry);
  }

  private releaseAudio(): void {
    this.loadedKey = null;
    this.clearCache();
    const { media } = this.deps;
    if (!media.src) return;
    media.removeAttribute('src');
    media.load();
  }

  /** The nearest sentence from `index` on (back from it, for a `step` of -1) that is read, if any. */
  private spoken(index: number, step = 1): number | null {
    const document = this.state.document;
    for (let at = index; document && at >= 0 && at < document.segmentCount; at += step) {
      if (!document.skipped?.has(at)) return at;
    }
    return null;
  }

  private prefetchAround(document: PlayerDocument, index: number): void {
    const ahead: number[] = [];
    for (let next = this.spoken(index + 1); next !== null && ahead.length < PREFETCH_AHEAD;) {
      ahead.push(next);
      next = this.spoken(next + 1);
    }
    const last = ahead.at(-1) ?? index;
    for (const [cached, entry] of this.cache) {
      if (cached < index - KEEP_BEHIND || cached > last) this.drop(cached, entry);
    }
    for (const next of ahead) this.request(document.id, next, true).promise.catch(() => undefined);
  }

  /**
   * Move to a sentence. Playing from a skipped one, or stepping (`step` 1 or -1) onto one, moves on
   * to the nearest sentence that is read; while paused, a skipped sentence can still be shown.
   */
  private async goTo(rawIndex: number, autoplay: boolean, step?: number): Promise<void> {
    const document = this.state.document;
    if (!document) return;
    const clamped = Math.min(Math.max(rawIndex, 0), Math.max(document.segmentCount - 1, 0));
    const toward = step ?? 1;
    const index =
      autoplay || step
        ? (this.spoken(clamped, toward) ?? this.spoken(clamped, -toward) ?? clamped)
        : clamped;
    const generation = ++this.generation;
    this.completedPlays = 0;
    this.loadedKey = null;
    this.deps.media.pause();
    this.set({
      segmentIndex: index,
      status: autoplay ? 'loading' : 'paused',
      error: null,
      autoplayBlocked: false,
      currentTime: 0,
      wordTimes: undefined,
    });
    this.persist();
    if (!autoplay) {
      this.releaseAudio();
      return;
    }
    const entry = this.request(document.id, index, false);
    this.prefetchAround(document, index);
    try {
      const audio = await entry.promise;
      if (generation !== this.generation) return;
      this.deps.media.src = audio.url;
      this.loadedKey = this.key(index);
      this.deps.media.playbackRate = this.state.rate;
      this.deps.media.preservesPitch = true;
      this.set({ duration: audio.duration, wordTimes: audio.wordTimes });
      // Paused while the sentence was being generated: keep the audio ready, but don't start it.
      if (this.state.status !== 'loading') return;
      await this.startMedia(generation);
    } catch (error) {
      if (
        generation !== this.generation ||
        (error instanceof DOMException && error.name === 'AbortError')
      )
        return;
      this.set({ status: 'error', error: this.deps.toError(error) });
    }
  }

  private async startMedia(generation: number): Promise<void> {
    try {
      this.set({ autoplayBlocked: false });
      this.deps.media.playbackRate = this.state.rate;
      await this.deps.media.play();
      if (generation === this.generation) this.set({ status: 'playing', autoplayBlocked: false });
    } catch (error) {
      if (generation !== this.generation) return;
      // Browsers reject play() without a user gesture; stay ready instead of erroring.
      if (error instanceof DOMException && error.name === 'NotAllowedError')
        this.set({ status: 'paused', autoplayBlocked: true });
      else if (!(error instanceof DOMException && error.name === 'AbortError')) {
        this.set({ status: 'error', error: this.deps.toError(error) });
      }
    }
  }

  private onEnded(): void {
    if (this.loadedKey === null) return;
    const { segmentIndex, sentenceRepetitions } = this.state;
    this.completedPlays += 1;
    if (this.completedPlays < sentenceRepetitions && !this.sleepsBefore(segmentIndex)) {
      this.deps.media.currentTime = 0;
      this.set({ currentTime: 0 });
      void this.startMedia(this.generation);
      return;
    }
    const next = this.spoken(segmentIndex + 1);
    if (next === null) {
      const currentTime = this.deps.media.currentTime;
      this.generation += 1;
      this.releaseAudio();
      this.set({ status: 'ended', currentTime });
      this.persist();
      return;
    }
    if (this.sleepsBefore(next)) {
      // Stop between sentences, ready to carry on from the next one.
      this.set({ sleep: null });
      void this.goTo(next, false);
      return;
    }
    void this.goTo(next, true);
  }

  private sleepsBefore(next: number): boolean {
    const { sleep, segmentIndex } = this.state;
    if (!sleep) return false;
    if (sleep.kind === 'minutes') return this.now() >= sleep.endsAt;
    return this.sectionAt(next)?.index !== this.sectionAt(segmentIndex)?.index;
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private persist(): void {
    const { document, segmentIndex, voiceId } = this.state;
    if (document) this.deps.saveProgress(document.id, segmentIndex, voiceId);
  }
}
