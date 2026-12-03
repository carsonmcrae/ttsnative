// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify local interface cue synthesis and browser audio lifecycle.
 * Scope: Short distinct waveforms, lazy audio permission, preemption and cleanup.
 * Does NOT belong: Preference UI, user gestures or narration integration.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { playInterfaceCue, stopInterfaceCues, type InterfaceCue } from './interfaceCueAudio';

function makeSource() {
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
  return { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
}

function mockAudio(state: AudioContextState = 'running', resume = async () => {}) {
  const audio = {
    state,
    sampleRate: 24000,
    destination: {},
    resume: vi.fn(resume),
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

function deferredResumes() {
  const pending: Array<() => void> = [];
  const testAudio = mockAudio(
    'suspended',
    () => new Promise<void>((resolve) => pending.push(resolve)),
  );
  return { ...testAudio, pending };
}

afterEach(() => {
  stopInterfaceCues();
  vi.unstubAllGlobals();
});

describe('interface cue audio', () => {
  it('allocates audio only for an audible gesture and reuses its buffer', () => {
    const { audio, createContext } = mockAudio();
    playInterfaceCue('success', 40, false);
    playInterfaceCue('quiet', 0, true);
    playInterfaceCue('quiet', Number.NaN, true);
    expect(createContext).not.toHaveBeenCalled();

    playInterfaceCue('quiet', 25, true);
    playInterfaceCue('quiet', 125, true);
    expect(createContext).toHaveBeenCalledOnce();
    expect(audio.createBuffer).toHaveBeenCalledOnce();
    expect(audio.createGain.mock.results.map(({ value }) => value.gain.value)).toEqual([0.25, 1]);
  });

  it('synthesizes distinct short, soft sounds with broadband texture for disposal', () => {
    const { audio } = mockAudio();
    const cues: InterfaceCue[] = [
      'action',
      'primary',
      'quiet',
      'navigation',
      'toggle',
      'menu',
      'caution',
      'success',
      'failure',
      'trash',
      'play',
      'pause',
    ];
    const samples = cues.map((cue) => {
      playInterfaceCue(cue, 40, true);
      const source = audio.createBufferSource.mock.results.at(-1)!.value;
      const wave = source.buffer!.getChannelData();
      source.onended!();
      expect(wave.length / audio.sampleRate).toBeLessThan(0.25);
      expect(Math.max(...wave.map(Math.abs))).toBeLessThan(0.4);
      expect(Math.max(...wave.map(Math.abs))).toBeGreaterThan(0.08);
      expect(wave[0]).toBe(0);
      expect(Math.abs(wave.at(-1) ?? 0)).toBeLessThan(0.001);
      return wave;
    });
    expect(new Set(samples.map((wave) => wave.slice(0, 128).join(','))).size).toBe(cues.length);

    // Count polarity changes in the first 40 ms, before the metal rattle joins the rustle.
    const crossings = (wave: Float32Array) =>
      wave.slice(1, 960).reduce((count, sample, index) => {
        const negative = sample < 0;
        const previousNegative = wave[index]! < 0;
        return count + Number(negative !== previousNegative);
      }, 0);
    expect(crossings(samples[cues.indexOf('trash')])).toBeGreaterThan(
      crossings(samples[cues.indexOf('action')]) * 4,
    );
  });

  it('releases the old source and lets a completion cue take priority until it ends', () => {
    const { audio } = mockAudio();
    playInterfaceCue('primary', 40, true);
    const action = audio.createBufferSource.mock.results[0]!.value;
    const actionGain = audio.createGain.mock.results[0]!.value;
    const previousEnd = action.onended!;
    playInterfaceCue('success', 40, false);
    const success = audio.createBufferSource.mock.results[1]!.value;
    expect(action.stop).toHaveBeenCalledOnce();
    expect(action.disconnect).toHaveBeenCalledOnce();
    expect(actionGain.disconnect).toHaveBeenCalledOnce();
    expect(action.onended).toBeNull();

    previousEnd();
    expect(success.disconnect).not.toHaveBeenCalled();
    playInterfaceCue('quiet', 40, true);
    expect(audio.createBufferSource).toHaveBeenCalledTimes(2);
    success.onended!();
    expect(success.disconnect).toHaveBeenCalledOnce();
    playInterfaceCue('navigation', 40, true);
    expect(audio.createBufferSource).toHaveBeenCalledTimes(3);
  });

  it('plays only the newest gesture after a deferred browser resume', async () => {
    const { audio, pending } = deferredResumes();
    playInterfaceCue('action', 40, true);
    playInterfaceCue('failure', 40, false);
    playInterfaceCue('play', 65, true);
    expect(audio.resume).toHaveBeenCalledTimes(2);
    expect(audio.createBufferSource).not.toHaveBeenCalled();

    audio.state = 'running';
    pending[1]!();
    pending[0]!();
    await Promise.resolve();
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
    expect(audio.createGain.mock.results[0]!.value.gain.value).toBe(0.65);
  });

  it('invalidates a pending resume and does not restart for passive outcomes after stopping', async () => {
    const { audio, createContext, pending } = deferredResumes();
    playInterfaceCue('menu', 40, true);
    stopInterfaceCues();
    playInterfaceCue('failure', 40, false);
    audio.state = 'running';
    pending[0]!();
    await Promise.resolve();
    expect(audio.close).toHaveBeenCalledOnce();
    expect(createContext).toHaveBeenCalledOnce();
    expect(audio.createBufferSource).not.toHaveBeenCalled();
  });

  it('skips a deferred cue when the browser resumes without restoring audio output', async () => {
    const { audio, pending } = deferredResumes();
    playInterfaceCue('toggle', 40, true);
    pending[0]!();
    await Promise.resolve();
    expect(audio.createBufferSource).not.toHaveBeenCalled();
  });

  it('allows the next real gesture to recover after a blocked, unsupported or failed cue', async () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(() => playInterfaceCue('action', 40, true)).not.toThrow();
    vi.stubGlobal('AudioContext', function BrokenAudioContext() {
      throw new Error('Audio output unavailable');
    });
    expect(() => playInterfaceCue('action', 40, true)).not.toThrow();

    const { audio } = mockAudio('suspended', async () => {
      throw new DOMException('User gesture required', 'NotAllowedError');
    });
    playInterfaceCue('primary', 40, true);
    await Promise.resolve();
    expect(audio.createBufferSource).not.toHaveBeenCalled();
    audio.state = 'running';
    const broken = makeSource();
    broken.start.mockImplementationOnce(() => {
      throw new Error('Audio source unavailable');
    });
    audio.createBufferSource.mockReturnValueOnce(broken);
    playInterfaceCue('primary', 40, true);
    expect(broken.disconnect).toHaveBeenCalledOnce();
    playInterfaceCue('quiet', 40, true);
    expect(audio.createBufferSource.mock.results[1]!.value.start).toHaveBeenCalledOnce();
  });

  it('stops and disconnects active sound even if the media source already ended', () => {
    const { audio } = mockAudio();
    playInterfaceCue('menu', 40, true);
    const source = audio.createBufferSource.mock.results[0]!.value;
    source.stop.mockImplementationOnce(() => {
      throw new Error('Source ended');
    });
    stopInterfaceCues();
    expect(source.disconnect).toHaveBeenCalledOnce();
    expect(audio.createGain.mock.results[0]!.value.disconnect).toHaveBeenCalledOnce();
    expect(audio.close).toHaveBeenCalledOnce();
  });

  it('keeps the current cue when the replacement buffer fails to allocate', () => {
    const { audio } = mockAudio();
    playInterfaceCue('primary', 40, true);
    const primary = audio.createBufferSource.mock.results[0]!.value;
    audio.createBuffer.mockImplementationOnce(() => {
      throw new Error('Buffer unavailable');
    });
    playInterfaceCue('success', 40, false);
    expect(primary.disconnect).not.toHaveBeenCalled();
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
    primary.onended!();
    expect(primary.disconnect).toHaveBeenCalledOnce();
  });

  it('requires a gesture to recreate a closed context and tolerates a rejected close', async () => {
    const { audio, createContext } = mockAudio();
    playInterfaceCue('menu', 40, true);
    audio.state = 'closed';
    playInterfaceCue('success', 40, false);
    expect(createContext).toHaveBeenCalledOnce();
    stopInterfaceCues();
    expect(audio.close).not.toHaveBeenCalled();

    audio.state = 'running';
    playInterfaceCue('menu', 40, true);
    expect(createContext).toHaveBeenCalledTimes(2);
    audio.close.mockRejectedValueOnce(new Error('The window closed'));
    stopInterfaceCues();
    await Promise.resolve();
    expect(audio.close).toHaveBeenCalledOnce();
  });
});
