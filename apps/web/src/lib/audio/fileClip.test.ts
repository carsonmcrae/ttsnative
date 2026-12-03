// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the bounded browser audio decoder without requiring a real audio device.
 * Scope: File-backed input, mono frame budget, progress, short EOF, fallback and cleanup.
 * Does NOT belong: Browser codec support or the Voice Studio capture UI.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeFilePrefix } from './fileClip';

function backend(worklet: boolean, duration = 2, allocationError?: Error) {
  const port = { onmessage: vi.fn(), postMessage: vi.fn(), close: vi.fn() };
  const node = { disconnect: vi.fn(), connect: vi.fn(), onaudioprocess: vi.fn() };
  const addModule = vi.fn().mockResolvedValue(undefined);
  const close = vi.fn().mockResolvedValue(undefined);
  const pause = vi.fn();
  const load = vi.fn();
  const media = new EventTarget();
  let frames = 0;
  vi.stubGlobal(
    'AudioWorkletNode',
    worklet
      ? class {
          readonly port = port;
          readonly connect = node.connect;
          readonly disconnect = node.disconnect;
          constructor(_ctx: unknown, _name: string, config: AudioWorkletNodeOptions) {
            frames = config.processorOptions?.maxFrames as number;
          }
        }
      : undefined,
  );
  vi.stubGlobal(
    'AudioContext',
    class {
      readonly sampleRate = 24_000;
      readonly audioWorklet = { addModule };
      readonly destination = {};
      readonly close = close;
      readonly resume = vi.fn().mockResolvedValue(undefined);
      createMediaElementSource() {
        return { connect: () => node };
      }
      createScriptProcessor() {
        return node;
      }
    },
  );
  vi.stubGlobal(
    'Audio',
    class {
      readonly addEventListener = media.addEventListener.bind(media);
      readonly currentTime = 0.5;
      readonly duration = duration;
      readonly pause = pause;
      readonly load = load;
      readonly removeAttribute = vi.fn();
      readonly play = vi.fn().mockResolvedValue(undefined);
    },
  );
  const createObjectURL = vi.fn(() => {
    if (allocationError) throw allocationError;
    return 'blob:audio';
  });
  const revokeObjectURL = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override readonly createObjectURL = createObjectURL;
      static override readonly revokeObjectURL = revokeObjectURL;
    },
  );
  const file = new File(['recording'], 'session.flac');
  const arrayBuffer = vi.spyOn(file, 'arrayBuffer');
  const progress = vi.fn();
  const controller = new AbortController();
  const result = decodeFilePrefix(file, 1, controller.signal, progress);
  return {
    port,
    node,
    addModule,
    close,
    pause,
    load,
    progress,
    result,
    arrayBuffer,
    createObjectURL,
    revokeObjectURL,
    controller,
    frames: () => frames,
    emit: (event: string) => media.dispatchEvent(new Event(event)),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('decoding a large file prefix', () => {
  it('uses the file directly and returns only the requested samples', async () => {
    const view = backend(true);
    await Promise.resolve();
    expect(view.frames()).toBe(24_000);
    view.emit('waiting');
    view.emit('playing');
    view.emit('timeupdate');
    expect(view.port.postMessage.mock.calls).toEqual([['hold'], ['start']]);
    expect(view.progress).toHaveBeenCalledWith(0.5);
    view.port.onmessage({ data: new Float32Array(25_000).fill(0.125) });
    const clip = await view.result;
    expect(clip.samples).toHaveLength(24_000);
    expect(clip.samples.at(-1)).toBe(0.125);
    expect(clip.trimmed).toBe(true);
    expect(view.arrayBuffer).not.toHaveBeenCalled();
    expect(view.revokeObjectURL).toHaveBeenCalledWith('blob:audio');
    expect(view.port.close).toHaveBeenCalledOnce();
    expect(view.close).toHaveBeenCalledOnce();
    view.pause.mockClear();
    view.port.onmessage({ data: new Float32Array([1]) });
    expect(view.pause).not.toHaveBeenCalled();
    expect(clip.samples.at(-1)).toBe(0.125);
  });

  it('flushes a short source at its end and releases the decoder', async () => {
    const view = backend(true, 0.5);
    await Promise.resolve();
    view.port.onmessage({ data: new Float32Array(340) });
    view.emit('ended');
    expect(view.port.postMessage).toHaveBeenCalledWith('stop');
    view.port.onmessage({ data: 'done' });
    const clip = await view.result;
    expect(clip.samples).toHaveLength(340);
    expect(clip.trimmed).toBe(false);
    expect(view.load).toHaveBeenCalledOnce();
  });

  it('accepts a file with the fallback on a browser without AudioWorklet', async () => {
    const view = backend(false);
    const block = { inputBuffer: { getChannelData: () => new Float32Array(800) } };
    view.node.onaudioprocess(block);
    view.emit('playing');
    view.node.onaudioprocess(block);
    view.emit('ended');
    expect((await view.result).samples).toHaveLength(800);
    expect(view.addModule).not.toHaveBeenCalled();
    expect(view.node.disconnect).toHaveBeenCalledOnce();
  });

  it('reports a browser file decode failure and releases the temporary URL', async () => {
    const view = backend(false);
    view.emit('error');
    await expect(view.result).rejects.toThrow('couldn’t read the recording');
    expect(view.revokeObjectURL).toHaveBeenCalledWith('blob:audio');
  });

  it('releases the audio context when the browser cannot open a temporary file URL', async () => {
    const view = backend(true, 2, new Error('File URL could not be created.'));
    await expect(view.result).rejects.toThrow('File URL could not be created.');
    expect(view.close).toHaveBeenCalledOnce();
    expect(view.revokeObjectURL).not.toHaveBeenCalled();
  });

  it('cancels during setup and declines an already cancelled import', async () => {
    const view = backend(true);
    view.controller.abort();
    await expect(view.result).rejects.toMatchObject({ name: 'AbortError' });
    const file = new File([], 'empty.wav');
    await expect(decodeFilePrefix(file, 1, view.controller.signal, vi.fn())).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(view.close).toHaveBeenCalledOnce();
  });

  it('reports stalled and empty files in plain language', async () => {
    vi.useFakeTimers();
    const stalled = backend(false);
    const check = expect(stalled.result).rejects.toThrow('stopped making progress');
    await vi.advanceTimersByTimeAsync(20_001);
    await check;
    const empty = backend(false);
    empty.emit('ended');
    await expect(empty.result).rejects.toThrow('no audio samples');
  });
});
