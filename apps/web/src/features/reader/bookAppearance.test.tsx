// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise appearance overrides through the book's Reading settings.
 * Scope: Applying typography and indentation without replacing the passage, and returning to defaults.
 * Does NOT belong: Navigation, audio playback, or grading the visual rendering.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { documentDetail, mockReaderApi, renderWithApp } from '@/test/render';
import ReaderPage from './ReaderPage';

const book = documentDetail();

it('applies a book layout live and restores the device layout on request', async () => {
  localStorage.setItem('ltts.readingText', JSON.stringify({ indent: 'first-line' }));
  mockReaderApi(book);
  const user = userEvent.setup();
  renderWithApp(<ReaderPage />, { path: '/read/:documentId', route: '/read/' + book.id });
  const experience = within(await screen.findByRole('region', { name: 'Reading experience' }));
  await user.click(experience.getByText('Reading settings', { exact: true }));
  const appearance = experience.getByRole('switch', {
    name: 'Customize appearance for this book',
  });
  const text = await screen.findByRole('button', { name: 'Sentence 2.' });
  const prose = text.closest<HTMLElement>('.document-prose')!;

  await user.click(appearance);
  await user.click(experience.getByRole('radio', { name: 'Extra large' }));
  expect(prose.style.getPropertyValue('--reader-scale')).toBe('1.32');
  expect(prose.contains(text)).toBe(true);
  expect(JSON.parse(localStorage.getItem('ltts.readingLayout.book.' + book.id)!)).toHaveProperty(
    'size',
    'xlarge',
  );
  expect(text.closest('p')).toHaveClass('indent-[1.5em]');

  await user.click(experience.getByRole('checkbox', { name: 'Indent paragraphs' }));
  expect(text.closest('p')).not.toHaveClass('indent-[1.5em]');
  await user.click(experience.getByRole('button', { name: 'Use default indentation' }));
  expect(text.closest('p')).toHaveClass('indent-[1.5em]');

  await user.click(appearance);
  expect(prose.style.getPropertyValue('--reader-scale')).toBe('1');
  expect(experience.getByText('Uses your device’s reading appearance.')).toBeVisible();
});
