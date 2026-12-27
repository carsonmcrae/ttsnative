// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Import a short reference clip from a large, browser-playable audio file.
 * Scope: File-backed decoding with a bounded mono PCM buffer, progress, and cancellation.
 * Does NOT belong: Whole-file conversion, playback controls, or microphone permissions.
 */
import { WORKLET_URL } from './pcmRecorder';
import { type DecodedClip, resample, TARGET_RATE } from './wav';

const STALL_MS = 20_000;

export class FileClipError extends Error {}

export async function decodeFilePrefix(
  file: File,
  seconds: number,
  signal: AbortSignal,
  onProgress: (seconds: number) => void,
): Promise<DecodedClip> {
  signal.throwIfAborted();
  const context = new AudioContext();
  const audio = new Audio();
  const pcm = new Float32Array(Math.floor(seconds * context.sampleRate));
  let length = 0;
  let url: string | undefined;
  let idle: ReturnType<typeof globalThis.setTimeout> | undefined;
  let node: AudioWorkletNode | ScriptProcessorNode | undefined;
  let finished = false;
  const events = new AbortController();
  try {
    const sourceUrl = URL.createObjectURL(file);
    url = sourceUrl;
    const trimmed = await new Promise<boolean>((resolve, reject) => {
      let capturing = false;
      const stop = () => {
        if (length === 0) {
          reject(
            new FileClipError(
              'There were no audio samples to import. Choose a recording containing speech.',
            ),
          );
          return;
        }
        audio.pause();
        resolve(audio.duration > seconds);
      };
      const save = (chunk: Float32Array) => {
        if (finished) return;
        const count = Math.min(chunk.length, pcm.length - length);
        pcm.set(chunk.subarray(0, count), length);
        length += count;
        if (length === pcm.length) stop();
      };
      const watch = () => {
        globalThis.clearTimeout(idle);
        idle = globalThis.setTimeout(
          () =>
            reject(
              new FileClipError(
                'Reading the recording stopped making progress. Try reopening the file.',
              ),
            ),
          STALL_MS,
        );
      };
      const options = { signal: events.signal };
      signal.addEventListener('abort', () => reject(signal.reason), options);
      const setCapturing = (active: boolean) => {
        capturing = active;
        if (node && 'port' in node) node.port.postMessage(active ? 'start' : 'hold');
      };
      audio.addEventListener('playing', () => setCapturing(true), options);
      audio.addEventListener('waiting', () => setCapturing(false), options);
      audio.addEventListener(
        'timeupdate',
        () => {
          watch();
          onProgress(Math.min(audio.currentTime, seconds));
        },
        options,
      );
      audio.addEventListener(
        'error',
        () =>
          reject(
            new FileClipError(
              'This browser couldn’t read the recording. Try opening it in another browser or saving it as WAV.',
            ),
          ),
        options,
      );
      audio.addEventListener(
        'ended',
        () => {
          if (node && 'port' in node) node.port.postMessage('stop');
          else stop();
        },
        options,
      );
      const start = async () => {
        if (context.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
          await context.audioWorklet.addModule(WORKLET_URL);
          if (signal.aborted || finished) return;
          const worklet = new AudioWorkletNode(context, 'pcm-capture', {
            channelCount: 1,
            channelCountMode: 'explicit',
            processorOptions: { maxFrames: pcm.length, deferStart: true },
          });
          worklet.port.onmessage = ({ data }: MessageEvent<Float32Array | 'done'>) => {
            if (data === 'done') stop();
            else save(data);
          };
          node = worklet;
        } else {
          // Paired browsers on local HTTP may expose Web Audio without AudioWorklet.
          const processor = context.createScriptProcessor(4096, 1, 1);
          processor.onaudioprocess = (event) => {
            if (capturing) save(event.inputBuffer.getChannelData(0));
          };
          node = processor;
        }
        context.createMediaElementSource(audio).connect(node).connect(context.destination);
        audio.src = sourceUrl;
        const resume = context.resume();
        await Promise.all([resume, audio.play()]);
      };
      watch();
      void start().catch(reject);
    });
    const samples = await resample(pcm.subarray(0, length), context.sampleRate, TARGET_RATE);
    signal.throwIfAborted();
    return { samples, sampleRate: TARGET_RATE, trimmed };
  } finally {
    finished = true;
    events.abort();
    globalThis.clearTimeout(idle);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if (node && 'port' in node) node.port.close();
    node?.disconnect();
    if (url) URL.revokeObjectURL(url);
    void context.close();
  }
}
