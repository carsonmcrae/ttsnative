// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Defines the services the narration controller uses.
 * Scope: The audio element, prepared sentence results, reading progress, errors and the clock.
 * Does NOT belong: Playback state and navigation.
 */
import { reportError, type ErrorReport } from '@/lib/errorReports';
import type { WordTime } from '@/lib/wordTiming';

export interface PlayerError {
  code: string;
  message: string;
  report?: ErrorReport;
}

export function playbackReport(failure: PlayerError) {
  return failure.report ?? reportError(failure, 'runtime', failure.code);
}

export interface SegmentAudio {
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
  readonly paused?: boolean;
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
