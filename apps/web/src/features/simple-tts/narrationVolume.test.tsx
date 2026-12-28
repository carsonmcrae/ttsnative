// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check Simple TTS narration and preview volume on the same device as the Library.
 * Scope: Live adjustment, switching controls, unavailable storage and hardware-only volume.
 * Does NOT belong: Audio rendering or changing the loudness of exports.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { PlaybackController } from '@/features/player/controller';
import { PlayerBar } from '@/features/player/PlayerBar';
import { openMixer } from '@/test/audio';
import { documentDetail, mockReaderApi, PlayerSpy, renderWithApp } from '@/test/render';
import { mediaElement } from '@/test/simpleMedia';
import SimpleTtsPage from './SimpleTtsPage';

const level = 'ltts.narrationVolume';
const slider = { name: 'Narration volume' };
const book = documentDetail();

afterEach(() => {
  vi.unstubAllGlobals();
});

function preparePage() {
  mockReaderApi(book, {
    'POST /api/voices/': () =>
      new Response(null, { headers: { 'X-Audio-Url': '/api/audio/narration' } }),
  });
  let reader!: PlaybackController;
  const view = renderWithApp(
    <>
      <main>
        <SimpleTtsPage />
      </main>
      <PlayerBar />
      <PlayerSpy
        onPlayer={({ controller }) => {
          reader = controller;
        }}
      />
    </>,
  );
  const page = within(screen.getByRole('main'));
  fireEvent.change(page.getByLabelText('Text to read'), { target: { value: 'Read this aloud.' } });
  return { ...view, reader, page, volume: page.getByRole('slider', slider) };
}

it('raises a muted passage in place and shares live changes with the Library and voice preview', async () => {
  localStorage.setItem(level, '0');
  const user = userEvent.setup();
  const { media, reader, page, volume } = preparePage();
  expect(volume).toHaveAttribute('aria-valuetext', '0%');
  await user.click(await page.findByRole('button', { name: 'Play' }));
  await page.findByText('Reading aloud');
  const passage = mediaElement();
  expect(passage.volume).toBe(0);
  volume.focus();
  await user.keyboard('{End}');
  expect(passage.volume).toBe(1);
  expect(media).toMatchObject({ volume: 1 });
  expect(localStorage.getItem(level)).toBe('100');
  expect(page.getByText('Reading aloud')).toBeVisible();
  await act(() => reader.load(book, 0, false));
  const player = screen.getByRole('region', { name: 'Audio player' });
  const mixer = within(await openMixer(user, player));
  const libraryVolume = mixer.getByRole('slider', slider);
  expect(libraryVolume).toHaveAttribute('aria-valuetext', '100%');
  libraryVolume.focus();
  await user.keyboard('{ArrowLeft}{Escape}');
  expect(volume).toHaveAttribute('aria-valuetext', '99%');
  expect(passage.volume).toBe(0.99);
  await user.click(page.getByRole('button', { name: 'Preview voice' }));
  await page.findByRole('button', { name: 'Stop preview' });
  const preview = mediaElement();
  expect(preview).not.toBe(passage);
  expect(preview.volume).toBe(0.99);
  volume.focus();
  await user.keyboard('{ArrowLeft}');
  expect(preview.volume).toBe(0.98);
  expect(media).toMatchObject({ volume: 0.98 });
  expect(localStorage.getItem(level)).toBe('98');
});

it('keeps the new level when starting again even when this browser cannot save it', async () => {
  localStorage.setItem(level, '5');
  const user = userEvent.setup();
  const { volume, router } = preparePage();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('No space', 'QuotaExceededError');
  });
  volume.focus();
  await user.keyboard('{End}');
  await act(() => router.navigate('/elsewhere'));
  await act(() => router.navigate('/'));
  expect(screen.getByRole('slider', slider)).toHaveAttribute('aria-valuetext', '100%');
  fireEvent.change(screen.getByLabelText('Text to read'), { target: { value: 'Another line.' } });
  await user.click(await screen.findByRole('button', { name: 'Play' }));
  await screen.findByText('Reading aloud');
  expect(mediaElement().volume).toBe(1);
  expect(localStorage.getItem(level)).toBe('5');
});

it('explains how to change the volume on a device that ignores slider changes', () => {
  vi.spyOn(HTMLMediaElement.prototype, 'volume', 'set').mockImplementation(() => {});
  const { page, volume } = preparePage();
  expect(volume).toHaveAttribute('data-disabled');
  expect(page.getByText(/sets the narration level with its own volume buttons/)).toBeVisible();
});
