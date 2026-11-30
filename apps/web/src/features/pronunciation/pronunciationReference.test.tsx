// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Test local reference recording from permission through playback and cleanup.
 * Scope: Timed and manual capture, microphone failures, and closing while capture is pending.
 * Does NOT belong: Browser microphone integration or synthesized pronunciation previews.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MicRecorder } from '@/lib/audio/recorder';
import { PronunciationReference } from './PronunciationReference';

const record = () => fireEvent.click(screen.getByRole('button', { name: 'Start recording' }));
const stop = () => fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }));

function open() {
  const result = render(<PronunciationReference />);
  fireEvent.click(screen.getByText('Record a pronunciation reference'));
  return result;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('requests the microphone on click, plays the clip, and revokes it on close', async () => {
  const start = vi.spyOn(MicRecorder.prototype, 'start').mockResolvedValue();
  const finish = vi.spyOn(MicRecorder.prototype, 'stop').mockResolvedValue(new Blob(['clip']));
  const release = vi.spyOn(MicRecorder.prototype, 'release').mockImplementation(() => {});
  const { unmount } = open();
  expect(start).not.toHaveBeenCalled();
  record();
  expect(screen.getByText(/Waiting for microphone permission/)).toBeVisible();
  expect(await screen.findByText(/Recording for up to six seconds/)).toBeVisible();
  const stopButton = screen.getByRole('button', { name: 'Stop recording' });
  act(() => {
    fireEvent.click(stopButton);
    fireEvent.click(stopButton);
  });
  expect(screen.getByText(/Preparing your recording/)).toBeVisible();
  expect(await screen.findByLabelText('Your pronunciation recording')).toHaveAttribute(
    'src',
    'blob:mock',
  );
  expect(finish).toHaveBeenCalledOnce();
  expect(release).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: 'Record again' })).toBeVisible();
  unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock');
});

it('bounds capture time and reports an empty clip', async () => {
  vi.useFakeTimers();
  vi.spyOn(MicRecorder.prototype, 'start').mockResolvedValue();
  vi.spyOn(MicRecorder.prototype, 'stop').mockResolvedValue(new Blob());
  open();
  await act(async () => record());
  await act(() => vi.advanceTimersByTimeAsync(6000));
  expect(screen.getByText(/No audio was recorded/)).toBeVisible();
  expect(screen.queryByLabelText('Your pronunciation recording')).not.toBeInTheDocument();
});

it('keeps typed correction available when the microphone is blocked or capture fails', async () => {
  vi.spyOn(MicRecorder.prototype, 'start')
    .mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'))
    .mockResolvedValueOnce();
  vi.spyOn(MicRecorder.prototype, 'stop').mockRejectedValue(new Error('Device disconnected'));
  open();
  record();
  expect(await screen.findByText(/Microphone access was blocked/)).toBeVisible();
  record();
  await screen.findByText(/Recording for up to six seconds/);
  stop();
  expect(await screen.findByText(/The recording could not be finished/)).toBeVisible();
});

it.each([true, false])(
  'releases pending permission on dialog close, granted=%s',
  async (granted) => {
    let settle!: () => void;
    vi.spyOn(MicRecorder.prototype, 'start').mockImplementation(
      () =>
        new Promise<void>((resolve, reject) => {
          settle = () => (granted ? resolve() : reject(new Error('Denied')));
        }),
    );
    const release = vi.spyOn(MicRecorder.prototype, 'release').mockImplementation(() => {});
    const { unmount } = open();
    record();
    unmount();
    expect(release).toHaveBeenCalledOnce();
    await act(async () => settle());
    expect(release).toHaveBeenCalledTimes(2);
  },
);

it.each([true, false])('ignores delayed completion after close, recorded=%s', async (recorded) => {
  vi.spyOn(MicRecorder.prototype, 'start').mockResolvedValue();
  let complete!: () => void;
  vi.spyOn(MicRecorder.prototype, 'stop').mockImplementation(
    () =>
      new Promise<Blob>((resolve, reject) => {
        complete = () =>
          recorded ? resolve(new Blob(['clip'])) : reject(new Error('Microphone lost'));
      }),
  );
  const { unmount } = open();
  record();
  await screen.findByText(/Recording for up to six seconds/);
  stop();
  unmount();
  const baseline = vi.mocked(URL.createObjectURL).mock.calls.length;
  await act(async () => complete());
  await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(baseline));
});
