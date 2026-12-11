// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Define the state shared by the narration controller and its clients.
 * Scope: Playing document metadata, sentence position, audio time and preferences.
 * Does NOT belong: Media side effects or playback controls.
 */
import type { WordTime } from '@/lib/wordTiming';
import type { PlayerError } from './controllerDependencies';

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
export type SentenceRepetitions = (typeof SENTENCE_REPETITIONS)[number];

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
