// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify preset arming, live volume and output interruption.
 * Scope: Trust and priority during idle and pending device transitions.
 * Does NOT belong: Preference labels, event classification or the narration player.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanUpInterfaceCueAudio, deferredResumes, mockAudio } from '@/test/interfaceCueAudio';
import {
  playInterfaceCue,
  prepareInterfaceCues,
  setInterfaceCueVolume,
  stopInterfaceCues,
} from './interfaceCueAudio';

afterEach(cleanUpInterfaceCueAudio);

describe('interface cue presets and gain', () => {
  it('keeps a rapid important result during Minimal arming ahead of ordinary or success cues', async () => {
    const { audio, pending } = deferredResumes();
    const armed = prepareInterfaceCues({ outcomesOnly: true });
    playInterfaceCue('failure', 60, false);
    playInterfaceCue('trash', 65, false);
    playInterfaceCue('success', 40, false);
    playInterfaceCue('action', 35, true);
    expect(audio.createBuffer).not.toHaveBeenCalled();
    expect(audio.resume).toHaveBeenCalledOnce();
    audio.state = 'running';
    pending[0]!();
    await expect(armed).resolves.toBe(true);
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
    expect(audio.createGain.mock.results[0]!.value.gain.value).toBe(0.65);
  });

  it('updates the in-progress gain and only starts a waiting outcome at the new volume', () => {
    const { audio, createContext } = mockAudio();
    setInterfaceCueVolume(50);
    expect(createContext).not.toHaveBeenCalled();
    playInterfaceCue('action', 40, true);
    playInterfaceCue('trash', 80, false);
    const incomingGain = audio.createGain.mock.results[0]!.value.gain;
    setInterfaceCueVolume(30);
    expect(incomingGain.setTargetAtTime).toHaveBeenCalledWith(0.3, audio.currentTime, 0.008);
    expect(audio.createBufferSource).toHaveBeenCalledOnce();

    incomingGain.setTargetAtTime.mockImplementationOnce(() => {
      throw new Error('Audio output changed');
    });
    setInterfaceCueVolume(25);
    const source = audio.createBufferSource.mock.results[0]!.value;
    source.onended!();
    expect(audio.createGain.mock.results[1]!.value.gain.value).toBe(0.25);
    const playing = audio.createBufferSource.mock.results[1]!.value;
    playInterfaceCue('failure', 30, false);
    setInterfaceCueVolume(0);
    expect(playing.stop).toHaveBeenCalledOnce();
    expect(audio.close).toHaveBeenCalledOnce();
    expect(audio.createBufferSource).toHaveBeenCalledTimes(2);
  });

  it('uses new volume for a waiting wake and cancels it if volume goes to zero', async () => {
    const { audio, pending } = deferredResumes();
    const armed = prepareInterfaceCues({ outcomesOnly: true });
    playInterfaceCue('success', 40, false);
    setInterfaceCueVolume(20);
    audio.state = 'running';
    pending[0]!();
    await expect(armed).resolves.toBe(true);
    expect(audio.createGain.mock.results[0]!.value.gain.value).toBe(0.2);

    const first = audio.createBufferSource.mock.results[0]!.value;
    first.onended!();
    audio.state = 'suspended';
    const interrupted = prepareInterfaceCues({ outcomesOnly: true });
    playInterfaceCue('success', 40, false);
    setInterfaceCueVolume(0);
    audio.state = 'running';
    pending[1]!();
    await expect(interrupted).resolves.toBe(false);
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
  });

  it('parks Minimal silently and does not wake on another trusted arm until a result arrives', async () => {
    vi.useFakeTimers();
    const { audio, createContext } = mockAudio();
    await expect(prepareInterfaceCues({ outcomesOnly: true })).resolves.toBe(true);
    expect(audio.createBuffer).not.toHaveBeenCalled();
    expect(audio.createBufferSource).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(audio.suspend).toHaveBeenCalledOnce();
    expect(audio.close).not.toHaveBeenCalled();
    await expect(prepareInterfaceCues({ outcomesOnly: true })).resolves.toBe(true);
    playInterfaceCue('action', 40, false);
    expect(audio.resume).not.toHaveBeenCalled();
    playInterfaceCue('success', 40, false);
    await vi.advanceTimersByTimeAsync(0);
    expect(audio.resume).toHaveBeenCalledOnce();
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
    expect(createContext).toHaveBeenCalledOnce();
  });

  it('plays a terminal result that arrives while Minimal changes to suspended', async () => {
    vi.useFakeTimers();
    const { audio } = mockAudio();
    let finishParking: () => void;
    audio.suspend.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishParking = () => {
            audio.state = 'suspended';
            resolve();
          };
        }),
    );
    await prepareInterfaceCues({ outcomesOnly: true });
    await vi.advanceTimersByTimeAsync(2000);
    expect(audio.state).toBe('running');
    await expect(prepareInterfaceCues({ outcomesOnly: true })).resolves.toBe(true);
    playInterfaceCue('failure', 40, false);
    expect(audio.resume).not.toHaveBeenCalled();
    finishParking!();
    await vi.advanceTimersByTimeAsync(0);
    expect(audio.resume).toHaveBeenCalledOnce();
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
  });

  it('does not attempt to play a parked passive result during an OS audio interruption', async () => {
    vi.useFakeTimers();
    const { audio } = mockAudio();
    await prepareInterfaceCues({ outcomesOnly: true });
    await vi.advanceTimersByTimeAsync(2000);
    Object.defineProperty(audio, 'state', { value: 'interrupted' });
    playInterfaceCue('trash', 40, false);
    expect(audio.resume).not.toHaveBeenCalled();
    expect(audio.createBufferSource).not.toHaveBeenCalled();

    await expect(prepareInterfaceCues({ outcomesOnly: true })).resolves.toBe(true);
    expect(audio.resume).toHaveBeenCalledOnce();
    expect(audio.createBufferSource).not.toHaveBeenCalled();
  });

  it('discards an interrupted source and queued result before trusted recovery', async () => {
    const { audio } = mockAudio();
    await prepareInterfaceCues({ outcomesOnly: true });
    audio.onstatechange!();
    playInterfaceCue('success', 40, false);
    playInterfaceCue('trash', 40, false);
    const current = audio.createBufferSource.mock.results[0]!.value;
    audio.onstatechange!();
    expect(current.stop).not.toHaveBeenCalled();

    audio.state = 'suspended';
    audio.onstatechange!();
    expect(current.stop).toHaveBeenCalledOnce();
    expect(current.disconnect).toHaveBeenCalledOnce();
    expect(current.onended).toBeNull();
    playInterfaceCue('failure', 40, false);
    expect(audio.resume).not.toHaveBeenCalled();

    await expect(prepareInterfaceCues({ outcomesOnly: true })).resolves.toBe(true);
    expect(audio.createBufferSource).toHaveBeenCalledOnce();
    playInterfaceCue('success', 40, false);
    expect(audio.createBufferSource).toHaveBeenCalledTimes(2);
    stopInterfaceCues();
    expect(audio.onstatechange).toBeNull();
  });
});
