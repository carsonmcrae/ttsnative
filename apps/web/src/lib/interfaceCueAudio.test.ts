// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify local interface cue synthesis and browser audio lifecycle.
 * Scope: Short distinct waveforms, lazy audio permission, preemption and cleanup.
 * Does NOT belong: Preference UI, user gestures or narration integration.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  playInterfaceCue,
  prepareInterfaceCues,
  stopInterfaceCues,
  type InterfaceCue,
} from './interfaceCueAudio';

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

function mockAudio(state: AudioContextState = 'running', resume?: () => Promise<void>) {
  const audio = {
    state,
    sampleRate: 24000,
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
  vi.useRealTimers();
  vi.restoreAllMocks();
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
    audio.createBufferSource.mock.results[0]!.value.onended!();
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

  it('finishes the old cue and queues just one higher-priority outcome without overlap', () => {
    const { audio } = mockAudio();
    playInterfaceCue('primary', 40, true);
    const action = audio.createBufferSource.mock.results[0]!.value;
    const actionGain = audio.createGain.mock.results[0]!.value;
    const previousEnd = action.onended!;
    playInterfaceCue('success', 40, false);
    playInterfaceCue('trash', 65, false);
    playInterfaceCue('success', 45, false);
    playInterfaceCue('quiet', 40, true);
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
    expect(action.stop).not.toHaveBeenCalled();
    expect(action.disconnect).not.toHaveBeenCalled();
    previousEnd();
    const outcome = audio.createBufferSource.mock.results[1]!.value;
    expect(action.disconnect).toHaveBeenCalledOnce();
    expect(actionGain.disconnect).toHaveBeenCalledOnce();
    expect(action.onended).toBeNull();
    expect(audio.createGain.mock.results[1]!.value.gain.value).toBe(0.65);
    previousEnd();
    expect(outcome.disconnect).not.toHaveBeenCalled();
    outcome.onended!();
    expect(outcome.disconnect).toHaveBeenCalledOnce();
    playInterfaceCue('navigation', 40, true);
    expect(audio.createBufferSource).toHaveBeenCalledTimes(3);
  });

  it('plays only the newest gesture after a deferred browser resume', async () => {
    const { audio, pending } = deferredResumes();
    playInterfaceCue('action', 40, true);
    playInterfaceCue('failure', 40, false);
    playInterfaceCue('play', 65, true);
    expect(audio.resume).toHaveBeenCalledOnce();
    expect(audio.createBufferSource).not.toHaveBeenCalled();

    audio.state = 'running';
    pending[0]!();
    await Promise.resolve();
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
    expect(audio.createGain.mock.results[0]!.value.gain.value).toBe(0.65);
  });

  it.each(['play', 'pause'] as const)(
    'retains the confirmed operation %s after a click but skips extra transport sounds',
    (cue) => {
      const { audio } = mockAudio();
      playInterfaceCue('primary', 40, true);
      playInterfaceCue(cue, 20, true);
      audio.createBufferSource.mock.results[0]!.value.onended!();
      expect(audio.createBufferSource).toHaveBeenCalledOnce();

      playInterfaceCue('primary', 40, true);
      playInterfaceCue(cue, 62, false, { outcome: true });
      playInterfaceCue('quiet', 10, true);
      expect(audio.createBufferSource).toHaveBeenCalledTimes(2);
      audio.createBufferSource.mock.results[1]!.value.onended!();
      expect(audio.createBufferSource).toHaveBeenCalledTimes(3);
      expect(audio.createGain.mock.results[2]!.value.gain.value).toBe(0.62);
    },
  );

  it('invalidates a pending resume and does not restart for passive outcomes after stopping', async () => {
    const { audio, createContext, pending } = deferredResumes();
    playInterfaceCue('menu', 40, true);
    const armed = prepareInterfaceCues();
    stopInterfaceCues();
    playInterfaceCue('failure', 40, false);
    audio.state = 'running';
    pending[0]!();
    await Promise.resolve();
    await expect(armed).resolves.toBe(false);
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
    await expect(prepareInterfaceCues()).resolves.toBe(false);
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

  it('recovers after a waiting outcome fails to allocate', () => {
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
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
    playInterfaceCue('success', 40, false);
    expect(audio.createBufferSource).toHaveBeenCalledTimes(2);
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

  it('arms silently for a trusted event and releases audio when the event never plays a cue', async () => {
    vi.useFakeTimers();
    const { audio, createContext } = mockAudio();
    await expect(prepareInterfaceCues()).resolves.toBe(true);
    expect(createContext).toHaveBeenCalledOnce();
    expect(audio.createBufferSource).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(audio.close).toHaveBeenCalledOnce();
  });

  it('reuses nearby disabled previews and closes their context when idle', async () => {
    vi.useFakeTimers();
    const { audio, createContext } = mockAudio();
    playInterfaceCue('action', 40, true, { previewOnly: true });
    audio.createBufferSource.mock.results[0]!.value.onended!();
    await vi.advanceTimersByTimeAsync(1750);
    playInterfaceCue('quiet', 40, true, { previewOnly: true });
    expect(createContext).toHaveBeenCalledOnce();
    audio.createBufferSource.mock.results[1]!.value.onended!();
    await vi.advanceTimersByTimeAsync(1000);
    expect(audio.close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(audio.close).toHaveBeenCalledOnce();
    expect(audio.suspend).not.toHaveBeenCalled();
  });

  it('parks an idle context and resumes it for a passive cue without rebuilding its buffer', async () => {
    vi.useFakeTimers();
    const { audio, createContext } = mockAudio();
    playInterfaceCue('success', 40, true);
    audio.createBufferSource.mock.results[0]!.value.onended!();
    await vi.advanceTimersByTimeAsync(2000);
    expect(audio.suspend).toHaveBeenCalledOnce();
    expect(audio.close).not.toHaveBeenCalled();

    playInterfaceCue('success', 40, false);
    await vi.advanceTimersByTimeAsync(0);
    expect(audio.resume).toHaveBeenCalledOnce();
    expect(audio.createBufferSource).toHaveBeenCalledTimes(2);
    expect(createContext).toHaveBeenCalledOnce();
    expect(audio.createBuffer).toHaveBeenCalledOnce();
  });

  it('requires a new trusted gesture after an external suspension', async () => {
    const { audio } = mockAudio();
    playInterfaceCue('toggle', 40, true);
    audio.createBufferSource.mock.results[0]!.value.onended!();
    audio.state = 'suspended';
    playInterfaceCue('success', 40, false);
    expect(audio.resume).not.toHaveBeenCalled();
    await expect(prepareInterfaceCues()).resolves.toBe(true);
    expect(audio.resume).toHaveBeenCalledOnce();
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
  });

  it('drops an armed gesture if the browser takes too long to restore audio', async () => {
    vi.useFakeTimers();
    const { audio, pending } = deferredResumes();
    const armed = prepareInterfaceCues();
    playInterfaceCue('primary', 40, true);
    await vi.advanceTimersByTimeAsync(350);
    await expect(armed).resolves.toBe(false);
    expect(audio.close).toHaveBeenCalledOnce();
    audio.state = 'running';
    pending[0]!();
    await vi.advanceTimersByTimeAsync(0);
    expect(audio.createBufferSource).not.toHaveBeenCalled();
  });

  it('rejects hidden starts and discards a wake if the tab was hidden in the meantime', async () => {
    const { audio, createContext, pending } = deferredResumes();
    const visibility = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    await expect(prepareInterfaceCues()).resolves.toBe(false);
    playInterfaceCue('success', 40, true);
    expect(createContext).not.toHaveBeenCalled();
    visibility.mockReturnValue(false);
    const armed = prepareInterfaceCues();
    visibility.mockReturnValue(true);
    audio.state = 'running';
    pending[0]!();
    await expect(armed).resolves.toBe(false);
    expect(audio.close).toHaveBeenCalledOnce();
    expect(audio.createBufferSource).not.toHaveBeenCalled();
  });

  it('replaces a waiting preview with the latest selection and drops it after interruption', () => {
    const { audio } = mockAudio();
    const visibility = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    playInterfaceCue('menu', 40, true, { previewOnly: true });
    playInterfaceCue('quiet', 50, true, { previewOnly: true });
    playInterfaceCue('toggle', 60, true, { previewOnly: true });
    audio.createBufferSource.mock.results[0]!.value.onended!();
    expect(audio.createGain.mock.results[1]!.value.gain.value).toBe(0.6);

    playInterfaceCue('menu', 25, true, { previewOnly: true });
    audio.state = 'suspended';
    audio.createBufferSource.mock.results[1]!.value.onended!();
    expect(audio.createBufferSource).toHaveBeenCalledTimes(2);

    audio.state = 'running';
    playInterfaceCue('toggle', 30, true, { previewOnly: true });
    playInterfaceCue('pause', 25, true, { previewOnly: true });
    visibility.mockReturnValue(true);
    audio.createBufferSource.mock.results[2]!.value.onended!();
    expect(audio.createBufferSource).toHaveBeenCalledTimes(3);
  });

  it('releases audio when the browser rejects or throws during idle suspension', async () => {
    vi.useFakeTimers();
    const { audio } = mockAudio();
    audio.suspend.mockRejectedValueOnce(new Error('Suspension failed'));
    playInterfaceCue('quiet', 40, true);
    audio.createBufferSource.mock.results[0]!.value.onended!();
    await vi.advanceTimersByTimeAsync(2000);
    expect(audio.close).toHaveBeenCalledOnce();

    audio.suspend.mockImplementationOnce(() => {
      throw new Error('Context unavailable');
    });
    playInterfaceCue('quiet', 40, true);
    audio.createBufferSource.mock.results[1]!.value.onended!();
    await vi.advanceTimersByTimeAsync(2000);
    expect(audio.close).toHaveBeenCalledTimes(2);
  });

  it('does not resume an in-flight suspension once the user has turned sounds off', async () => {
    vi.useFakeTimers();
    const { audio } = mockAudio();
    let suspensionFailed: () => void;
    audio.suspend.mockImplementationOnce(() => {
      audio.state = 'suspended';
      return new Promise<void>((_resolve, reject) => {
        suspensionFailed = () => reject(new Error('Audio context closed'));
      });
    });
    playInterfaceCue('pause', 40, true);
    audio.createBufferSource.mock.results[0]!.value.onended!();
    await vi.advanceTimersByTimeAsync(2000);
    const armed = prepareInterfaceCues();
    stopInterfaceCues();
    suspensionFailed!();
    await vi.advanceTimersByTimeAsync(0);
    await expect(armed).resolves.toBe(false);
    expect(audio.resume).not.toHaveBeenCalled();
    expect(audio.close).toHaveBeenCalledOnce();
  });

  it('allows a gesture to reopen after arming encounters a synchronous browser error', async () => {
    const { audio, createContext } = mockAudio('suspended');
    createContext.mockImplementationOnce(() => {
      throw new Error('Context unavailable');
    });
    await expect(prepareInterfaceCues()).resolves.toBe(false);

    audio.resume.mockImplementationOnce(() => {
      throw new Error('Audio output unavailable');
    });
    await expect(prepareInterfaceCues()).resolves.toBe(false);
    expect(audio.close).toHaveBeenCalledOnce();
    await expect(prepareInterfaceCues()).resolves.toBe(true);
  });
});
