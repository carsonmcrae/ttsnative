// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify local dictation setup and cancellation at the UI boundary.
 * Scope: Simulated device and local server, with real WAV encoding.
 * Does NOT belong: Installed WebView2 or physical microphone certification.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { PcmRecorder } from '@/lib/audio/pcmRecorder';
import { DICTATION_INPUT_KEY } from '@/lib/deviceSettings';
import { MicrophoneError } from '@/lib/audio/recorder';
import { json, mockApi } from '@/test/render';
import { NativeDictation } from './NativeDictation';

afterEach(() => {
  localStorage.removeItem(DICTATION_INPUT_KEY);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function openNative() {
  const user = userEvent.setup();
  const onText = vi.fn();
  const view = render(<NativeDictation controls="draft" onText={onText} />);
  return {
    ...view,
    user,
    onText,
    dictate: () => user.click(screen.getByRole('button', { name: 'Dictate' })),
  };
}

function hold<T>() {
  let answer!: (value: T) => void;
  const pending = new Promise<T>((resolve) => {
    answer = resolve;
  });
  return { pending, answer };
}

const ready = { supported: true, installed: true };
const clip = { samples: new Float32Array([0.1, 0.2, 0.1]), sampleRate: 16_000 };
it('lets the writer test and reuse a specific input without transcribing the test', async () => {
  const { calls } = mockApi({ 'GET /api/dictation': ready });
  vi.stubGlobal('navigator', {
    mediaDevices: {
      enumerateDevices: async () => [
        { kind: 'audioinput', deviceId: 'headset', label: 'USB headset' },
      ],
    },
  });
  const start = vi.spyOn(PcmRecorder.prototype, 'start').mockResolvedValue();
  let level = 0;
  let muted = true;
  vi.spyOn(PcmRecorder.prototype, 'level').mockImplementation(() => level);
  vi.spyOn(PcmRecorder.prototype, 'activeInput').mockImplementation(() => ({
    label: 'USB headset',
    muted,
  }));
  const { user, dictate } = openNative();
  await user.click(screen.getByRole('button', { name: 'Microphone settings' }));
  await user.selectOptions(
    screen.getByLabelText('Dictation microphone'),
    await screen.findByText('USB headset'),
  );
  await user.click(screen.getByRole('button', { name: 'Test microphone' }));
  expect(await screen.findByText('Input opened: USB headset')).toBeVisible();
  expect(screen.getByText('Microphone access: Allowed')).toBeVisible();
  expect(screen.getByText(/reports that the microphone track is muted/)).toBeVisible();
  muted = false;
  expect(await screen.findByText(/No audio activity yet/)).toBeVisible();
  level = 0.02;
  expect(await screen.findByText(/Very quiet input/)).toBeVisible();
  level = 0.6;
  await waitFor(() => expect(screen.getByRole('meter')).toHaveAttribute('value', '0.6'));
  expect(screen.getByText(/Audio activity detected/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Stop microphone test' }));
  expect(calls).toHaveLength(0);
  await dictate();
  expect(start).toHaveBeenNthCalledWith(1, 'headset', expect.any(Function));
  expect(start).toHaveBeenNthCalledWith(2, 'headset', expect.any(Function));
});

it('toggles dictation from the editor shortcut and diagnoses an unavailable selected input', async () => {
  mockApi({ 'GET /api/dictation': ready, 'POST /api/dictation/transcribe': { text: 'Hello.' } });
  localStorage.setItem('ltts.dictationInput', JSON.stringify('removed'));
  vi.spyOn(PcmRecorder.prototype, 'start')
    .mockRejectedValueOnce(new MicrophoneError('no-device', 'No microphone.'))
    .mockResolvedValue();
  vi.spyOn(PcmRecorder.prototype, 'stop').mockResolvedValue(clip);
  const onText = vi.fn();
  render(
    <>
      <textarea id="draft" aria-label="Draft" />
      <NativeDictation controls="draft" onText={onText} />
    </>,
  );
  const editor = screen.getByRole('textbox', { name: 'Draft' });
  const shortcut = { code: 'KeyD', altKey: true, shiftKey: true };
  fireEvent.keyDown(editor, { code: 'KeyA' });
  fireEvent.keyDown(editor, { code: 'KeyD' });
  fireEvent.keyDown(editor, { ...shortcut, shiftKey: false });
  fireEvent.keyDown(editor, { ...shortcut, repeat: true });
  fireEvent.keyDown(editor, shortcut);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The selected microphone is unavailable.',
  );
  fireEvent.keyDown(editor, shortcut);
  await screen.findByRole('button', { name: 'Stop and transcribe' });
  fireEvent.keyDown(editor, shortcut);
  await waitFor(() => expect(onText).toHaveBeenCalledWith('Hello.'));
});

it('shows a saved input even if device enumeration fails', async () => {
  localStorage.setItem(DICTATION_INPUT_KEY, JSON.stringify('headset'));
  vi.stubGlobal('navigator', {
    mediaDevices: { enumerateDevices: vi.fn().mockRejectedValue(new Error('denied')) },
  });
  const { user } = openNative();
  await user.click(screen.getByRole('button', { name: 'Microphone settings' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t list microphones');
  expect(screen.getByLabelText('Dictation microphone')).toHaveValue('headset');
  await user.click(screen.getByRole('button', { name: 'Microphone settings' }));
  expect(screen.queryByLabelText('Dictation microphone')).not.toBeInTheDocument();
});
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
  expect(await screen.findByText(/up to 146 MiB/)).toBeVisible();
  expect(calls.every(({ method }) => method === 'GET')).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Download offline dictation' }));
  await user.click(await screen.findByRole('button', { name: 'Dictate' }));
  await user.click(await screen.findByRole('button', { name: 'Stop and transcribe' }));
  expect(onText).toHaveBeenCalledExactlyOnceWith('Wait here.');
  const capture = calls.find(({ path }) => path.endsWith('/transcribe'));
  expect(capture?.body).toBeInstanceOf(Blob);
  expect((capture?.body as Blob).type).toBe('audio/wav');
});

it('guides local source setup and checks prerequisites before starting a build', async () => {
  let buildToolsReady = false;
  const { calls } = mockApi({
    'GET /api/dictation': () => ({
      supported: true,
      installed: false,
      setup: 'source-build',
      buildToolsReady,
    }),
    'POST /api/dictation/install': ready,
  });
  const { user, dictate } = openNative();
  await dictate();
  expect(await screen.findByText(/verified source/)).toBeVisible();
  expect(screen.getByText(/Install CMake and your system/)).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Build and download offline dictation' }),
  ).toBeDisabled();
  expect(calls.map(({ method }) => method)).toEqual(['GET']);

  await user.click(screen.getByRole('button', { name: /^Cancel$/ }));
  buildToolsReady = true;
  await dictate();
  const install = await screen.findByRole('button', {
    name: 'Build and download offline dictation',
  });
  expect(install).toBeEnabled();
  await user.click(install);
  expect(await screen.findByRole('button', { name: 'Dictate' })).toBeEnabled();
  expect(calls.map(({ method }) => method)).toEqual(['GET', 'GET', 'POST']);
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
  expect(await screen.findByRole('alert')).toHaveTextContent('Microphone access was blocked.');
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  await screen.findByRole('button', { name: 'Stop and transcribe' });
  act(() => disconnect?.());
  act(() => disconnect?.());
  expect(screen.getByRole('alert')).toHaveTextContent('Reconnect');
  expect(screen.getByRole('button', { name: 'Dictate' })).toBeEnabled();
});

it('provides a report reference for an unexpected browser microphone failure', async () => {
  mockApi({ 'GET /api/dictation': { supported: true, installed: true } });
  vi.spyOn(PcmRecorder.prototype, 'start').mockRejectedValueOnce(
    new DOMException('Unexpected driver result', 'UnknownError'),
  );
  const { dictate, onText } = openNative();
  await dictate();
  expect(await screen.findByRole('link', { name: 'Report on GitHub' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Dictate' })).toBeEnabled();
  expect(onText).not.toHaveBeenCalled();
});

it('can dismiss setup and retry an optional download after it fails', async () => {
  mockApi({
    'GET /api/dictation': { supported: true, installed: false },
    'POST /api/dictation/install': json(
      { error: { code: 'disk_full', message: 'Free disk space.' } },
      507,
    ),
  });
  const { user, dictate } = openNative();
  await dictate();
  await user.click(await screen.findByRole('button', { name: 'Cancel' }));
  await dictate();
  await user.click(await screen.findByRole('button', { name: 'Download offline dictation' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Free disk space');
  expect(screen.getByRole('button', { name: 'Dictate' })).toBeEnabled();
});

it('explains that the current OS cannot run the optional Windows recognizer', async () => {
  mockApi({ 'GET /api/dictation': { supported: false, installed: false } });
  const { dictate } = openNative();
  await dictate();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Set up a verified Whisper.cpp runtime',
  );
});

it.each([
  [new MicrophoneError('no-device', 'No microphone was found.'), 'No microphone was found.'],
  [
    new MicrophoneError('busy', 'The microphone is in use.', 'Close the other recorder.'),
    'Close the other recorder.',
  ],
] as const)('preserves curated microphone troubleshooting', async (failure, message) => {
  mockApi({ 'GET /api/dictation': ready });
  vi.spyOn(PcmRecorder.prototype, 'start').mockRejectedValue(failure);
  const { dictate } = openNative();
  await dictate();
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
});

it('discards a device opened after cancel and ignores a stale permission refusal', async () => {
  const first = hold<void>();
  const second = hold<void>();
  mockApi({ 'GET /api/dictation': ready });
  const start = vi
    .spyOn(PcmRecorder.prototype, 'start')
    .mockReturnValueOnce(first.pending)
    .mockReturnValueOnce(
      second.pending.then(() => {
        throw new Error('Denied late');
      }),
    );
  const release = vi.spyOn(PcmRecorder.prototype, 'release');
  const { user, dictate } = openNative();
  await dictate();
  await user.click(await screen.findByRole('button', { name: 'Cancel dictation' }));
  await act(async () => first.answer());
  expect(start).toHaveBeenCalledTimes(1);
  expect(release).toHaveBeenCalledTimes(2);
  await dictate();
  await user.click(await screen.findByRole('button', { name: 'Cancel dictation' }));
  await act(async () => second.answer());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('drops a recording canceled before its PCM worklet returns', async () => {
  const frames = hold<typeof clip>();
  const { calls } = mockApi({ 'GET /api/dictation': ready });
  vi.spyOn(PcmRecorder.prototype, 'start').mockResolvedValue();
  vi.spyOn(PcmRecorder.prototype, 'stop').mockReturnValue(frames.pending);
  const { user, onText, dictate } = openNative();
  await dictate();
  await user.click(await screen.findByRole('button', { name: 'Stop and transcribe' }));
  await user.click(screen.getByRole('button', { name: 'Cancel dictation' }));
  await act(async () => frames.answer(clip));
  expect(calls).toHaveLength(1);
  expect(onText).not.toHaveBeenCalled();
});

it.each([{ text: 'Discard this' }, json({ error: { code: 'busy', message: 'Busy' } }, 429)])(
  'stops at the limit and ignores a late result after cancellation',
  async (result) => {
    const output = hold<typeof result>();
    mockApi({
      'GET /api/dictation': ready,
      'POST /api/dictation/transcribe': () => output.pending,
    });
    vi.spyOn(PcmRecorder.prototype, 'start').mockResolvedValue();
    const stop = vi.spyOn(PcmRecorder.prototype, 'stop').mockResolvedValue(clip);
    const timer = vi.spyOn(globalThis, 'setTimeout');
    const { user, onText, dictate } = openNative();
    await dictate();
    await screen.findByRole('button', { name: 'Stop and transcribe' });
    const callback = timer.mock.calls.find(([, ms]) => ms === 58_000)?.[0];
    expect(typeof callback).toBe('function');
    await act(async () => (callback as () => void)());
    expect(stop).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Cancel dictation' }));
    await act(async () => output.answer(result));
    expect(onText).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  },
);

it('offers retry when speech cannot be recognized', async () => {
  mockApi({ 'GET /api/dictation': ready, 'POST /api/dictation/transcribe': { text: '' } });
  vi.spyOn(PcmRecorder.prototype, 'start').mockResolvedValue();
  vi.spyOn(PcmRecorder.prototype, 'stop').mockResolvedValue(clip);
  const { user, onText, dictate } = openNative();
  await dictate();
  await user.click(await screen.findByRole('button', { name: 'Stop and transcribe' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No speech was recognized');
  expect(onText).not.toHaveBeenCalled();
});

it('reports a transcription failure and lets a new recording recover', async () => {
  const failure = json(
    { error: { code: 'dictation_unavailable', message: 'The recognizer could not run.' } },
    503,
  );
  const transcribe = vi.fn().mockReturnValueOnce(failure).mockReturnValue({ text: 'Recovered.' });
  mockApi({ 'GET /api/dictation': ready, 'POST /api/dictation/transcribe': transcribe });
  vi.spyOn(PcmRecorder.prototype, 'start').mockResolvedValue();
  vi.spyOn(PcmRecorder.prototype, 'stop').mockResolvedValue(clip);
  const { user, onText, dictate } = openNative();
  const finish = async () =>
    user.click(await screen.findByRole('button', { name: 'Stop and transcribe' }));
  await dictate();
  await finish();
  expect(await screen.findByRole('alert')).toHaveTextContent('The recognizer could not run.');
  expect(onText).not.toHaveBeenCalled();
  await dictate();
  await finish();
  await waitFor(() => expect(onText).toHaveBeenCalledExactlyOnceWith('Recovered.'));
});

it('ignores a late setup check after the writer cancels', async () => {
  const status = hold<typeof ready>();
  mockApi({ 'GET /api/dictation': () => status.pending });
  const start = vi.spyOn(PcmRecorder.prototype, 'start');
  const { user, dictate } = openNative();
  await dictate();
  await user.click(await screen.findByRole('button', { name: 'Cancel dictation' }));
  await act(async () => status.answer(ready));
  expect(start).not.toHaveBeenCalled();
});

it('keeps an unstructured recorder failure out of the error report', async () => {
  mockApi({ 'GET /api/dictation': ready });
  vi.spyOn(PcmRecorder.prototype, 'start').mockRejectedValue('Private source error');
  const { dictate } = openNative();
  await dictate();
  const message = await screen.findByRole('alert');
  expect(message).toHaveTextContent('Try dictation again.');
  expect(message).not.toHaveTextContent('Private source error');
});

it('releases a live microphone when the writer leaves the chapter', async () => {
  mockApi({ 'GET /api/dictation': ready });
  vi.spyOn(PcmRecorder.prototype, 'start').mockResolvedValue();
  const release = vi.spyOn(PcmRecorder.prototype, 'release');
  const { unmount, dictate } = openNative();
  await dictate();
  await screen.findByRole('button', { name: 'Stop and transcribe' });
  unmount();
  expect(release).toHaveBeenCalledOnce();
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
