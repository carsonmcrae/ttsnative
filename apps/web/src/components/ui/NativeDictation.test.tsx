// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify Windows dictation setup and cancellation at the UI boundary.
 * Scope: Simulated device and local server, with real WAV encoding.
 * Does NOT belong: Installed WebView2 or physical microphone certification.
 */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { PcmRecorder } from '@/lib/audio/pcmRecorder';
import { mockApi } from '@/test/render';
import { NativeDictation } from './NativeDictation';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function openNative() {
  const user = userEvent.setup();
  const onText = vi.fn();
  render(<NativeDictation controls="draft" onText={onText} />);
  return { user, onText };
}
it('requires an explicit download and sends only the captured WAV to localhost', async () => {
  let installed = false;
  const { calls } = mockApi({
    'GET /api/dictation': () => ({ supported: true, installed }),
    'POST /api/dictation/install': () => ({ supported: true, installed: (installed = true) }),
    'POST /api/dictation/transcribe': { text: 'Wait here.' },
  });
  vi.spyOn(PcmRecorder.prototype, 'start').mockResolvedValue();
  vi.spyOn(PcmRecorder.prototype, 'stop').mockResolvedValue({
    samples: new Float32Array([0.1, 0.2, 0.1]),
    sampleRate: 16_000,
  });
  const { user, onText } = openNative();

  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  expect(await screen.findByText(/about 146 MiB/)).toBeVisible();
  expect(calls.every(({ method }) => method === 'GET')).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Download offline dictation' }));
  await user.click(await screen.findByRole('button', { name: 'Dictate' }));
  await user.click(await screen.findByRole('button', { name: 'Stop and transcribe' }));
  expect(onText).toHaveBeenCalledExactlyOnceWith('Wait here.');
  const capture = calls.find(({ path }) => path.endsWith('/transcribe'));
  expect(capture?.body).toBeInstanceOf(Blob);
  expect((capture?.body as Blob).type).toBe('audio/wav');
});

it('cancels and returns to an editable draft without sending audio', async () => {
  const { calls } = mockApi({ 'GET /api/dictation': { supported: true, installed: true } });
  vi.spyOn(PcmRecorder.prototype, 'start').mockResolvedValue();
  const release = vi.spyOn(PcmRecorder.prototype, 'release');
  const { user, onText } = openNative();
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  await screen.findByRole('button', { name: 'Stop and transcribe' });
  await user.click(screen.getByRole('button', { name: 'Cancel dictation' }));
  expect(release).toHaveBeenCalledOnce();
  expect(onText).not.toHaveBeenCalled();
  expect(calls).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Dictate' })).toBeEnabled();
});

it('explains permission denial and recovers from device disconnection', async () => {
  mockApi({ 'GET /api/dictation': { supported: true, installed: true } });
  let disconnect: (() => void) | undefined;
  vi.spyOn(PcmRecorder.prototype, 'start')
    .mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'))
    .mockImplementationOnce(async (_device, onEnded) => {
      disconnect = onEnded;
    });
  const user = userEvent.setup();
  render(<NativeDictation controls="draft" onText={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Permission denied');
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  await screen.findByRole('button', { name: 'Stop and transcribe' });
  act(() => disconnect?.());
  expect(screen.getByRole('alert')).toHaveTextContent('Reconnect');
  expect(screen.getByRole('button', { name: 'Dictate' })).toBeEnabled();
});

it('recognizes silence without making a transcription request', async () => {
  const { calls } = mockApi({ 'GET /api/dictation': { supported: true, installed: true } });
  vi.spyOn(PcmRecorder.prototype, 'start').mockResolvedValue();
  vi.spyOn(PcmRecorder.prototype, 'stop').mockResolvedValue({
    samples: new Float32Array(1600),
    sampleRate: 16_000,
  });
  const { user, onText } = openNative();
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  await user.click(await screen.findByRole('button', { name: 'Stop and transcribe' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No speech was heard');
  expect(calls).toHaveLength(1);
  expect(onText).not.toHaveBeenCalled();
});
