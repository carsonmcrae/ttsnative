// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Provide isolated Web Audio doubles for interface cue unit tests.
 * Scope: Track buffers, source connections, gain updates and audio context state.
 * Does NOT belong: Browser tests or narration doubles.
 */
import { vi } from 'vitest';
import { stopInterfaceCues } from '@/lib/interfaceCueAudio';

export function makeSource() {
  return {
    buffer: null as { getChannelData: () => Float32Array } | null,
    onended: null as (() => void) | null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };
}

function makeGain() {
  return { gain: { value: 1, setTargetAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() };
}

export function mockAudio(state: AudioContextState = 'running', resume?: () => Promise<void>) {
  const audio = {
    state,
    onstatechange: null as (() => void) | null,
    sampleRate: 24000,
    currentTime: 1.5,
    destination: {},
    resume: vi.fn(
      resume ??
        (async () => {
          audio.state = 'running';
        }),
    ),
    suspend: vi.fn(async (): Promise<void> => {
      audio.state = 'suspended';
    }),
    close: vi.fn(async () => {}),
    createBuffer: vi.fn((_channels: number, length: number) => {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    }),
    createBufferSource: vi.fn(makeSource),
    createGain: vi.fn(makeGain),
  };
  const createContext = vi.fn(function MockAudioContext() {
    return audio;
  });
  vi.stubGlobal('AudioContext', createContext);
  return { audio, createContext };
}

export function deferredResumes() {
  const pending: Array<() => void> = [];
  const testAudio = mockAudio(
    'suspended',
    () => new Promise<void>((resolve) => pending.push(resolve)),
  );
  return { ...testAudio, pending };
}

export function cleanUpInterfaceCueAudio(): void {
  stopInterfaceCues();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
}
