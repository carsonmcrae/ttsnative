// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check seed changes during Simple TTS playback.
 * Scope: Replaying the last passage without regenerating its neighbours.
 * Does NOT belong: Library styling or real voice model output.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { mockApi, preferences, renderWithApp, voice } from '@/test/render';
import SimpleTtsPage from './SimpleTtsPage';
import { playbackEnd } from '@/test/simpleMedia';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it('regenerates only the active Chatterbox passage, even after playback ends', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const { calls } = mockApi({
    'GET /api/preferences': preferences,
    'GET /api/voices': [voice({ engineId: 'chatterbox' })],
    'POST /api/voices/': () =>
      new Response(null, {
        headers: { 'X-Audio-Url': '/api/audio/retake', 'X-Audio-Duration': '2' },
      }),
  });
  const user = userEvent.setup();
  renderWithApp(<SimpleTtsPage />);
  fireEvent.change(screen.getByLabelText('Text to read'), {
    target: { value: 'Here we go. If this repeats, try again.' },
  });
  await user.click(await screen.findByRole('button', { name: 'Play' }));
  await screen.findByText('Reading aloud');
  const end = playbackEnd();
  end();
  await screen.findByText(/Passage 2 of 2/);
  await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));
  end();
  await screen.findByRole('button', { name: 'Play again' });
  const button = screen.getByRole('button', { name: 'Try another take' });
  await user.click(button);
  await screen.findByText(/Passage 2 · Take 2/);
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await screen.findByText(/Passage 2 · Take 3/);
  const bodies = calls
    .filter((c) => c.path.endsWith('/preview'))
    .map((c) => JSON.parse(String(c.body)));
  expect(bodies.slice(-2)).toEqual(
    [1, 2].map((take) => ({ text: 'If this repeats, try again.', pace: 1, take })),
  );
  expect(bodies.filter((b) => b.text === 'Here we go.')).toHaveLength(1);
  await user.click(screen.getByRole('button', { name: 'Stop' }));
  expect(button).not.toBeInTheDocument();
});
