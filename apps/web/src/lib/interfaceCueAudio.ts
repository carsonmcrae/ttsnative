// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Synthesize short, original interface sounds and play them locally.
 * Scope: The cue waveforms, one gesture-activated audio context and one source at a time.
 * Does NOT belong: Device preferences, interface event handling or narration audio.
 */

export type InterfaceCue =
  | 'action'
  | 'primary'
  | 'quiet'
  | 'navigation'
  | 'toggle'
  | 'menu'
  | 'caution'
  | 'success'
  | 'failure'
  | 'trash'
  | 'play'
  | 'pause';

type Note = readonly [start: number, length: number, pitch: number, level: number];

const NOTES: Record<Exclude<InterfaceCue, 'trash'>, readonly Note[]> = {
  action: [[0, 0.041, 580, 0.19]],
  primary: [
    [0, 0.051, 520, 0.16],
    [0.026, 0.061, 700, 0.18],
  ],
  quiet: [[0, 0.032, 410, 0.13]],
  navigation: [
    [0, 0.052, 690, 0.12],
    [0.039, 0.065, 550, 0.15],
  ],
  toggle: [
    [0, 0.027, 360, 0.14],
    [0.019, 0.045, 790, 0.15],
  ],
  menu: [
    [0, 0.049, 760, 0.13],
    [0.018, 0.047, 940, 0.1],
  ],
  caution: [
    [0, 0.064, 320, 0.15],
    [0.065, 0.08, 385, 0.18],
  ],
  success: [
    [0, 0.09, 440, 0.16],
    [0.056, 0.103, 554, 0.17],
    [0.112, 0.132, 659, 0.18],
  ],
  failure: [
    [0, 0.085, 450, 0.16],
    [0.069, 0.107, 340, 0.18],
  ],
  play: [
    [0, 0.056, 335, 0.14],
    [0.035, 0.08, 490, 0.16],
  ],
  pause: [
    [0, 0.04, 480, 0.14],
    [0.031, 0.055, 310, 0.15],
  ],
};

const TAU = Math.PI * 2;
const TRASH_SECONDS = 0.2;

function envelope(time: number, seconds: number, attack: number): number {
  return Math.min(time / attack, 1) * (1 - time / seconds) ** 2;
}

function writeNotes(samples: Float32Array, rate: number, notes: readonly Note[]): void {
  for (const [offset, seconds, pitch, level] of notes) {
    const start = Math.round(offset * rate);
    const size = Math.floor(seconds * rate);
    for (let index = 0; index < size; index += 1) {
      const time = index / rate;
      const phase = TAU * pitch * time;
      const tone = Math.sin(phase) + 0.16 * Math.sin(2 * phase);
      const at = start + index;
      samples[at] = samples[at]! + tone * level * envelope(time, seconds, 0.005);
    }
  }
}

/** A rustling drop, a short rim rattle and a quieter lid tap. */
function writeTrash(samples: Float32Array, rate: number): void {
  let seed = 7321;
  let smoothed = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    smoothed += 0.22 * (noise - smoothed);
    const rustle = (noise - smoothed) * (0.7 + 0.3 * Math.sin(TAU * 39 * time));
    const drop = time < 0.12 ? 0.22 * rustle * envelope(time, 0.12, 0.013) : 0;
    const impact = time - 0.056;
    const rattle =
      impact >= 0 && impact < 0.1
        ? (0.105 * Math.sin(TAU * 315 * impact) +
            0.067 * Math.sin(TAU * 707 * impact) +
            0.046 * Math.sin(TAU * 1148 * impact)) *
          envelope(impact, 0.1, 0.003)
        : 0;
    const lid = time - 0.119;
    const tap =
      lid >= 0
        ? (0.06 * Math.sin(TAU * 470 * lid) + 0.085 * rustle) *
          envelope(lid, TRASH_SECONDS - 0.119, 0.003)
        : 0;
    samples[index] = drop + rattle + tap;
  }
}

function makeBuffer(context: AudioContext, cue: InterfaceCue): AudioBuffer {
  const rate = context.sampleRate;
  const notes = cue === 'trash' ? [] : NOTES[cue];
  const seconds =
    cue === 'trash' ? TRASH_SECONDS : Math.max(...notes.map(([start, length]) => start + length));
  const buffer = context.createBuffer(1, Math.ceil(rate * seconds), rate);
  const samples = buffer.getChannelData(0);
  if (cue === 'trash') writeTrash(samples, rate);
  else writeNotes(samples, rate, notes);
  return buffer;
}

interface PlayingCue {
  source: AudioBufferSourceNode;
  gain: GainNode;
  outcome: boolean;
}

interface CueSession {
  context: AudioContext;
  buffers: Map<InterfaceCue, AudioBuffer>;
  playing: PlayingCue | null;
  request: number;
}

let session: CueSession | null = null;

function release(playing: PlayingCue): void {
  playing.source.onended = null;
  playing.source.disconnect();
  playing.gain.disconnect();
}

function stopPlaying(current: CueSession): void {
  const playing = current.playing;
  if (!playing) return;
  current.playing = null;
  release(playing);
  try {
    playing.source.stop();
  } catch {
    // The native source may already have ended.
  }
}

function startCue(current: CueSession, cue: InterfaceCue, volume: number): void {
  const outcome = cue === 'success' || cue === 'failure' || cue === 'trash';
  if (current.playing?.outcome && !outcome) return;
  const { context, buffers } = current;
  let candidate: PlayingCue | null = null;
  try {
    let buffer = buffers.get(cue);
    if (!buffer) {
      buffer = makeBuffer(context, cue);
      buffers.set(cue, buffer);
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    const playing: PlayingCue = { source, gain, outcome };
    stopPlaying(current);
    candidate = playing;
    current.playing = playing;
    source.onended = () => {
      if (current.playing !== playing) return;
      current.playing = null;
      release(playing);
    };
    source.buffer = buffer;
    gain.gain.value = Math.min(volume, 100) / 100;
    source.connect(gain);
    gain.connect(context.destination);
    source.start();
  } catch {
    if (candidate) {
      current.playing = null;
      release(candidate);
    }
    // Optional sound must never interrupt the action it accompanies.
  }
}

/** Volume is a percentage. Only a user gesture can create or resume the context. */
export function playInterfaceCue(cue: InterfaceCue, volume: number, userGesture: boolean): void {
  if (!Number.isFinite(volume) || volume <= 0) return;
  try {
    if (!session || session.context.state === 'closed') {
      if (!userGesture || typeof globalThis.AudioContext !== 'function') return;
      stopInterfaceCues();
      session = { context: new AudioContext(), buffers: new Map(), playing: null, request: 0 };
    }
    const current = session;
    const { context } = current;
    if (context.state === 'running') {
      current.request += 1;
      startCue(current, cue, volume);
    } else if (userGesture) {
      const request = ++current.request;
      void context
        .resume()
        .then(() => {
          if (session === current && request === current.request && context.state === 'running') {
            startCue(current, cue, volume);
          }
        })
        .catch(() => undefined);
    }
  } catch {
    // Audio may be unavailable in a WebView or blocked by device policy.
  }
}

export function stopInterfaceCues(): void {
  const current = session;
  session = null;
  if (!current) return;
  try {
    stopPlaying(current);
    if (current.context.state !== 'closed') void current.context.close().catch(() => undefined);
  } catch {
    // The window may be closing while the cue is playing.
  }
}
