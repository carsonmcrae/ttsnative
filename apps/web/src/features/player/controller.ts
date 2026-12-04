// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Framework-free playback engine for continuous, progressive document narration.
 * Scope: Sentence playback, prefetch, skip handling, progress, voice and pace changes, and sleep.
 * Does NOT belong: React bindings or reader UI.
 */
import type { WordTime } from '@/lib/wordTiming';
import type { ControllerDeps, PlayerError, SegmentAudio } from './controllerDependencies';

export type { ControllerDeps, MediaLike, PlayerError } from './controllerDependencies';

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

const PREFETCH_AHEAD = 3;
const KEEP_BEHIND = 1;

interface CacheEntry {
  key: string;
  controller: AbortController;
  promise: Promise<SegmentAudio>;
  status: 'pending' | 'ready' | 'failed';
}

type Listener = (state: PlayerState) => void;

export class PlaybackController {
  private state: PlayerState;
  private readonly listeners = new Set<Listener>();
  private readonly cache = new Map<number, CacheEntry>();
  private generation = 0;
  // Pause cancels a play attempt while allowing any pending sentence to finish preparing.
  private pauseVersion = 0;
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
    const { media } = deps;
    media.addEventListener('ended', () => this.onEnded());
    media.addEventListener('timeupdate', () => {
      if (this.loadedKey !== null) this.set({ currentTime: media.currentTime });
    });
    media.addEventListener('pause', () => {
      // Natural completion sends pause before ended. Stale events can outlive a source change.
      if (this.state.status === 'playing' && media.paused !== false && !media.ended)
        this.set({ status: 'paused' });
    });
    media.addEventListener('play', () => {
      if (this.loadedKey !== null && this.state.status === 'paused' && !media.paused)
        this.set({ status: 'playing', autoplayBlocked: false });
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
    this.pauseVersion += 1;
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

  /** Seek within audio already loaded for the current sentence, without restarting it. */
  seekTime(seconds: number): void {
    if (this.loadedKey === null || !Number.isFinite(seconds) || this.state.duration <= 0) return;
    const currentTime = Math.min(Math.max(seconds, 0), this.state.duration);
    this.deps.media.currentTime = currentTime;
    this.set({ currentTime });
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
    return this.refreshAudio();
  }

  setPace(pace: number): Promise<void> {
    if (pace === this.state.pace) return Promise.resolve();
    this.set({ pace });
    return this.refreshAudio();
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

  /** Replace edited clips, keeping an unaffected current sentence and prepared audio intact. */
  refreshAudio(indexes?: readonly number[]): Promise<void> {
    const { document, segmentIndex } = this.state;
    if (!indexes) {
      this.clearCache();
      return this.goTo(segmentIndex, this.isActive());
    }
    if (!document) return Promise.resolve();
    for (const index of indexes) {
      const entry = this.cache.get(index);
      if (entry) this.drop(index, entry);
    }
    if (indexes.includes(segmentIndex)) {
      const playable = this.spoken(segmentIndex) ?? this.spoken(segmentIndex, -1);
      return this.goTo(segmentIndex, playable !== null && this.isActive(), undefined, true);
    }
    if (this.isActive()) this.prefetchAround(document, segmentIndex);
    return Promise.resolve();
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

  private request(documentId: string, index: number, prefetch: boolean): CacheEntry {
    const key = this.key(index);
    const existing = this.cache.get(index);
    if (existing?.key === key && existing.status !== 'failed') return existing;
    if (existing) this.drop(index, existing);
    const controller = new AbortController();
    const entry: CacheEntry = {
      key,
      controller,
      status: 'pending',
      promise: this.deps.fetchSegment(
        documentId,
        index,
        this.state.voiceId,
        this.state.pace,
        prefetch,
        controller.signal,
      ),
    };
    void entry.promise.then(
      () => {
        entry.status = 'ready';
      },
      () => {
        entry.status = 'failed';
      },
    );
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
    this.clearCache();
    this.releaseSource();
  }

  private releaseSource(): void {
    this.loadedKey = null;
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
      if (
        cached < index - KEEP_BEHIND ||
        cached > last ||
        (cached < index && entry.status === 'pending')
      )
        this.drop(cached, entry);
    }
    for (const next of ahead) this.request(document.id, next, true);
  }

  /**
   * Move to a sentence. Playing from a skipped one, or stepping (`step` 1 or -1) onto one, moves on
   * to the nearest sentence that is read; while paused, a skipped sentence can still be shown.
   */
  private async goTo(
    rawIndex: number,
    autoplay: boolean,
    step?: number,
    keepPrefetch = false,
  ): Promise<void> {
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
      if (keepPrefetch) this.releaseSource();
      else this.releaseAudio();
      return;
    }
    const entry = this.request(document.id, index, false);
    if (entry.status !== 'ready') this.releaseSource();
    this.prefetchAround(document, index);
    await this.playPrepared(index, generation, entry);
  }

  private async playPrepared(index: number, generation: number, entry: CacheEntry): Promise<void> {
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
      for (const [cached, request] of this.cache) {
        if (request.status !== 'ready') this.drop(cached, request);
      }
      this.set({ status: 'error', error: this.deps.toError(error) });
    }
  }

  private async startMedia(generation: number): Promise<void> {
    const pauseVersion = this.pauseVersion;
    try {
      this.set({ autoplayBlocked: false });
      this.deps.media.playbackRate = this.state.rate;
      await this.deps.media.play();
      if (generation !== this.generation || pauseVersion !== this.pauseVersion) return;
      this.set({ status: 'playing', autoplayBlocked: false });
    } catch (error) {
      if (generation !== this.generation || pauseVersion !== this.pauseVersion) return;
      // Browsers reject play() without a user gesture; stay ready instead of erroring.
      if (error instanceof DOMException && error.name === 'NotAllowedError')
        this.set({ status: 'paused', autoplayBlocked: true });
      else if (!(error instanceof DOMException && error.name === 'AbortError')) {
        this.set({ status: 'error', error: this.deps.toError(error) });
      }
    }
  }

  private onEnded(): void {
    if (
      this.loadedKey === null ||
      this.state.status === 'paused' ||
      this.deps.media.ended === false
    )
      return;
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
