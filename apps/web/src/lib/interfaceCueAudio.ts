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

export interface InterfaceCueOptions {
  previewOnly?: boolean;
  outcome?: boolean;
}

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
const IDLE_MS = 2000;
const WAKE_DEADLINE_MS = 350;
const VOLUME_RAMP_SECONDS = 0.008;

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
}

interface CueRequest {
  cue: InterfaceCue;
  level: number;
  options: InterfaceCueOptions;
}

interface CueSession {
  context: AudioContext;
  buffers: Map<InterfaceCue, AudioBuffer>;
  playing: PlayingCue | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
  parked: Promise<void> | null;
  waking: { settled: Promise<boolean>; cancel: () => void } | null;
  pending: CueRequest | null;
  queued: CueRequest | null;
  retained: boolean;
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

function clearIdleTimer(current: CueSession): void {
  if (current.idleTimer !== null) clearTimeout(current.idleTimer);
  current.idleTimer = null;
}

function scheduleIdle(current: CueSession): void {
  if (current.playing || current.idleTimer !== null) return;
  current.idleTimer = setTimeout(() => {
    current.idleTimer = null;
    if (!current.retained || current.context.state !== 'running') {
      stopInterfaceCues();
      return;
    }
    // The app can wake a context it parked itself. It leaves external interruptions alone.
    const failed = () => {
      if (session === current) stopInterfaceCues();
    };
    try {
      current.parked = current.context.suspend().then(undefined, failed);
    } catch {
      failed();
    }
  }, IDLE_MS);
}

function queuePriority({ cue, options }: CueRequest): number {
  if (options.previewOnly) return 1;
  if (cue === 'trash' || cue === 'failure') return 3;
  if (options.outcome || cue === 'success') return 2;
  return 0;
}

function latestPreferred(previous: CueRequest | null, incoming: CueRequest): CueRequest {
  return !previous || queuePriority(incoming) >= queuePriority(previous) ? incoming : previous;
}

function startCue(current: CueSession, request: CueRequest): void {
  if (current.playing) {
    // Finish the short cue. Coalesce the same priority so a burst cannot build a long queue.
    if (queuePriority(request) > 0) current.queued = latestPreferred(current.queued, request);
    return;
  }
  const { cue, level, options } = request;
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
    const playing: PlayingCue = { source, gain };
    clearIdleTimer(current);
    candidate = playing;
    current.playing = playing;
    source.onended = () => {
      if (current.playing !== playing) return;
      current.playing = null;
      release(playing);
      const queued = current.queued;
      current.queued = null;
      if (queued && !document.hidden && ready(current)) startCue(current, queued);
      scheduleIdle(current);
    };
    source.buffer = buffer;
    gain.gain.value = level;
    source.connect(gain);
    gain.connect(context.destination);
    source.start();
    if (!options.previewOnly) current.retained = true;
  } catch {
    if (candidate) {
      current.playing = null;
      release(candidate);
    }
    scheduleIdle(current);
    // Optional sound must never interrupt the action it accompanies.
  }
}

function getSession(userGesture: boolean): CueSession | null {
  if (document.hidden) return null;
  if (session && session.context.state !== 'closed') return session;
  if (!userGesture || typeof globalThis.AudioContext !== 'function') return null;
  stopInterfaceCues();
  const current: CueSession = {
    context: new AudioContext(),
    buffers: new Map(),
    playing: null,
    idleTimer: null,
    parked: null,
    waking: null,
    pending: null,
    queued: null,
    retained: false,
  };
  current.context.onstatechange = () => {
    if (!current.playing || current.context.state === 'running') return;
    // Discard the interrupted tail and any queued outcome so recovery cannot replay stale cues.
    current.queued = null;
    stopPlaying(current);
    scheduleIdle(current);
  };
  session = current;
  return current;
}

function ready(current: CueSession): boolean {
  return current.context.state === 'running' && !current.parked && !current.waking;
}

function parking(current: CueSession): boolean {
  const { state } = current.context;
  return current.parked !== null && (state === 'suspended' || state === 'running');
}

function canWake(current: CueSession, request: CueRequest, userGesture: boolean): boolean {
  return (
    userGesture || (queuePriority(request) >= 2 && (current.waking !== null || parking(current)))
  );
}

function discardPending(current: CueSession): void {
  current.pending = null;
  current.queued = null;
  current.waking?.cancel();
}

function wake(current: CueSession): Promise<boolean> {
  if (current.waking) return current.waking.settled;
  clearIdleTimer(current);
  const parked = current.parked;
  current.parked = null;
  let done: (ready: boolean) => void;
  const settled = new Promise<boolean>((resolve) => {
    done = resolve;
  });
  const settle = (resumed: boolean): void => {
    if (current.waking?.settled !== settled) return;
    clearTimeout(deadline);
    current.waking = null;
    const pending = current.pending;
    current.pending = null;
    const succeeded =
      resumed && session === current && current.context.state === 'running' && !document.hidden;
    done(succeeded);
    if (!succeeded) {
      if (session === current) stopInterfaceCues();
      return;
    }
    if (pending) startCue(current, pending);
    scheduleIdle(current);
  };
  const deadline = setTimeout(() => settle(false), WAKE_DEADLINE_MS);
  current.waking = { settled, cancel: () => settle(false) };
  try {
    const resume = () => (session === current ? current.context.resume() : undefined);
    const running = parked ? parked.then(resume) : current.context.resume();
    void running.then(
      () => settle(true),
      () => settle(false),
    );
  } catch {
    settle(false);
  }
  return settled;
}

/** Call synchronously from a trusted gesture. Outcomes-only arming stays silent and parks when idle. */
export async function prepareInterfaceCues({
  outcomesOnly = false,
}: Readonly<{ outcomesOnly?: boolean }> = {}): Promise<boolean> {
  try {
    const current = getSession(true);
    if (!current) return false;
    if (outcomesOnly) {
      current.retained = true;
      if (parking(current)) return true;
    }
    if (!ready(current)) return await wake(current);
    scheduleIdle(current);
    return true;
  } catch {
    // Audio may be unavailable in a WebView or blocked by device policy.
    return false;
  }
}

function cueLevel(volume: number): number {
  return Number.isFinite(volume) ? Math.max(0, Math.min(volume, 100)) / 100 : 0;
}

/** Update the active and waiting cue gains without opening or resuming audio. */
export function setInterfaceCueVolume(volume: number): void {
  const level = cueLevel(volume);
  if (level === 0) {
    stopInterfaceCues();
    return;
  }
  const current = session;
  if (!current) return;
  if (current.pending) current.pending.level = level;
  if (current.queued) current.queued.level = level;
  try {
    current.playing?.gain.gain.setTargetAtTime(
      level,
      current.context.currentTime,
      VOLUME_RAMP_SECONDS,
    );
  } catch {
    // The output device may have stopped accepting audio updates.
  }
}

/** Volume is a percentage. A preview while disabled only keeps audio for its short idle window. */
export function playInterfaceCue(
  cue: InterfaceCue,
  volume: number,
  userGesture: boolean,
  options: InterfaceCueOptions = {},
): void {
  const level = cueLevel(volume);
  if (level === 0) return;
  try {
    const current = getSession(userGesture);
    if (!current) return;
    const request = { cue, level, options };
    if (ready(current)) startCue(current, request);
    else if (canWake(current, request, userGesture)) {
      current.pending = latestPreferred(current.pending, request);
      void wake(current);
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
    current.context.onstatechange = null;
    clearIdleTimer(current);
    discardPending(current);
    stopPlaying(current);
    if (current.context.state !== 'closed') void current.context.close().catch(() => undefined);
  } catch {
    // The window may be closing while the cue is playing.
  }
}
