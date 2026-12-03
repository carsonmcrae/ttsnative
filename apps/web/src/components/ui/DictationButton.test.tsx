// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the on-device dictation control.
 * Scope: Capability checks, language packs, final results, and cleanup with a fake recognizer.
 * Does NOT belong: Transcription quality or physical microphone testing.
 */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { appendDictation, DictationButton, insertDictation } from './DictationButton';

afterEach(() => vi.unstubAllGlobals());

it('leaves existing Markdown whitespace intact and separates words', () => {
  expect(appendDictation('', 'Next')).toBe('Next');
  expect(appendDictation('First', 'Next')).toBe('First Next');
  expect(appendDictation('First  \n', 'Next')).toBe('First  \nNext');
});

it('replaces selected text and preserves text on both sides of the insertion', () => {
  const field = document.createElement('textarea');
  field.value = 'A short draft.';
  field.setSelectionRange(2, 7);
  expect(insertDictation(field, 'long')).toEqual({ text: 'A long draft.', caret: 6 });
  field.setSelectionRange(2, 8);
  expect(insertDictation(field, 'long').text).toBe('A long draft.');
});

it('explains recovery and gives a matching report ID when the browser lacks recognition', async () => {
  vi.stubGlobal('SpeechRecognition', undefined);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<DictationButton controls="draft" onText={vi.fn()} />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Dictate' }));
  expect(screen.getByRole('alert')).toHaveTextContent('On-device dictation is unavailable');
  const report = log.mock.lastCall?.[1] as { id: string };
  const link = screen.getByRole<HTMLAnchorElement>('link', { name: 'Report on GitHub' });
  expect(new URL(link.href).searchParams.get('what')).toContain(report.id);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Use offline host dictation' }));
  expect(screen.getByRole('button', { name: 'Dictate' })).toBeEnabled();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  log.mockRestore();
});

it('keeps browser dictation available without offering host setup on the paired device', async () => {
  vi.stubGlobal('location', { hostname: '192.168.0.20' });
  const { user } = await openDictation('unavailable');
  expect(await screen.findByRole('alert')).toHaveTextContent('On-device dictation is unavailable');
  expect(screen.queryByRole('button', { name: 'Use offline host dictation' })).toBeNull();

  TestRecognition.available.mockResolvedValue('available');
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  await screen.findByRole('button', { name: 'Stop dictation' });
  expect(TestRecognition.latest.processLocally).toBe(true);
});

it('recovers from an unavailable locale by letting the writer choose English', async () => {
  const locale = vi.spyOn(navigator, 'language', 'get').mockReturnValue('fr-CA');
  try {
    const { user } = await openDictation('unavailable');
    await user.click(await screen.findByRole('button', { name: 'Use English (US)' }));
    TestRecognition.available.mockResolvedValue('available');
    await user.click(screen.getByRole('button', { name: 'Dictate' }));
    expect(TestRecognition.latest.lang).toBe('en-US');
  } finally {
    locale.mockRestore();
  }
});

it('reports a browser recognizer that fails before opening the microphone', async () => {
  class UnavailableRecognition {
    static available = vi.fn();
    constructor() {
      throw new Error('Unavailable');
    }
  }
  vi.stubGlobal('SpeechRecognition', UnavailableRecognition);
  render(<DictationButton controls="draft" onText={vi.fn()} />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Dictate' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t open the local recognizer');
});

class TestRecognition extends EventTarget {
  static available = vi.fn();
  static install = vi.fn();
  static latest: TestRecognition;
  processLocally = false;
  lang = '';
  continuous = false;

  constructor() {
    super();
    TestRecognition.latest = this;
  }

  start = vi.fn();
  stop = vi.fn(() => this.dispatchEvent(new Event('end')));
  abort = vi.fn(() => this.dispatchEvent(new Event('end')));
}

async function openDictation(availability: string | Promise<string>) {
  vi.stubGlobal('SpeechRecognition', TestRecognition);
  TestRecognition.available.mockReturnValue(Promise.resolve(availability));
  const user = userEvent.setup();
  const onText = vi.fn();
  const view = render(<DictationButton controls="draft" onText={onText} />);
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  return { user, onText, ...view };
}

it('offers a language pack, starts locally, and inserts final results only', async () => {
  vi.stubGlobal('SpeechRecognition', TestRecognition);
  TestRecognition.available.mockResolvedValue('downloadable');
  TestRecognition.install.mockResolvedValue(true);
  const onText = vi.fn();
  const user = userEvent.setup();
  const { unmount } = render(<DictationButton controls="draft" onText={onText} />);
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  await user.click(await screen.findByRole('button', { name: 'Install dictation language' }));
  const recognition = TestRecognition.latest;
  expect(recognition.processLocally).toBe(true);
  expect(recognition.lang).toBe(navigator.language);
  expect(recognition.start).toHaveBeenCalledOnce();
  const results = [
    { isFinal: true, 0: { transcript: 'Old' } },
    { isFinal: false, 0: { transcript: 'Interim' } },
    { isFinal: true, 0: { transcript: '  Next sentence. ' } },
  ];
  act(() => {
    recognition.dispatchEvent(Object.assign(new Event('result'), { results, resultIndex: 1 }));
  });
  expect(onText).toHaveBeenCalledExactlyOnceWith('Next sentence.');
  unmount();
  expect(recognition.abort).toHaveBeenCalledOnce();
});

it('reports rejected permissions without falling back to a remote service', async () => {
  vi.stubGlobal('SpeechRecognition', TestRecognition);
  TestRecognition.available.mockRejectedValue(new Error('Denied'));
  const user = userEvent.setup();
  render(<DictationButton controls="draft" onText={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  expect(await screen.findByText(/Couldn’t start local dictation/)).toBeVisible();
  expect(TestRecognition.latest.start).not.toHaveBeenCalled();
});

it('stops cleanly, ignores interim text, and reports microphone errors', async () => {
  const { user, onText } = await openDictation('available');
  const stop = await screen.findByRole('button', { name: 'Stop dictation' });
  const recognition = TestRecognition.latest;
  act(() => {
    recognition.dispatchEvent(
      Object.assign(new Event('result'), {
        results: [{ isFinal: false, 0: { transcript: 'Interim' } }],
        resultIndex: 0,
      }),
    );
    recognition.dispatchEvent(new Event('error'));
  });
  expect(onText).not.toHaveBeenCalled();
  expect(screen.getByText(/Check microphone permissions/)).toBeVisible();
  await user.click(stop);
  expect(recognition.stop).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: 'Dictate' })).toBeEnabled();
});

it('reports when a browser language pack cannot be installed', async () => {
  vi.stubGlobal('SpeechRecognition', TestRecognition);
  TestRecognition.available.mockResolvedValue('downloading');
  TestRecognition.install.mockResolvedValue(false);
  const user = userEvent.setup();
  render(<DictationButton controls="draft" onText={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  await user.click(await screen.findByRole('button', { name: 'Install dictation language' }));
  expect(await screen.findByText(/unavailable for this language/)).toBeVisible();
  expect(TestRecognition.latest.start).not.toHaveBeenCalled();
});

it('never starts a recognizer whose runtime lacks the local-only switch', async () => {
  class LegacyRecognition extends EventTarget {
    static available = vi.fn();
    start = vi.fn();
  }
  vi.stubGlobal('SpeechRecognition', LegacyRecognition);
  const user = userEvent.setup();
  render(<DictationButton controls="draft" onText={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Dictate' }));
  expect(screen.getByText(/unavailable in this browser/)).toBeVisible();
  expect(LegacyRecognition.available).not.toHaveBeenCalled();
});

it('abandons a pending capability check when the writer changes pages', async () => {
  let ready!: (status: string) => void;
  const { unmount } = await openDictation(
    new Promise<string>((resolve) => {
      ready = resolve;
    }),
  );
  const recognition = TestRecognition.latest;
  unmount();
  await act(async () => {
    ready('available');
  });
  expect(recognition.start).not.toHaveBeenCalled();
});

it('ignores late results and errors from a stopped session', async () => {
  const { user, onText } = await openDictation('available');
  await user.click(await screen.findByRole('button', { name: 'Stop dictation' }));
  act(() => {
    const results = [{ isFinal: true, 0: { transcript: 'Late text' } }];
    TestRecognition.latest.dispatchEvent(
      Object.assign(new Event('result'), { results, resultIndex: 0 }),
    );
    TestRecognition.latest.dispatchEvent(new Event('error'));
  });
  expect(onText).not.toHaveBeenCalled();
  expect(screen.queryByText(/Check microphone permissions/)).not.toBeInTheDocument();
});

it('ignores a rejected capability check after leaving the field', async () => {
  let deny!: (error: Error) => void;
  const { unmount } = await openDictation(
    new Promise<string>((_resolve, reject) => {
      deny = reject;
    }),
  );
  unmount();
  await act(async () => {
    deny(new Error('Denied'));
  });
  expect(TestRecognition.latest.start).not.toHaveBeenCalled();
});
