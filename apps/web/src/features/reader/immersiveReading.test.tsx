// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Regressions for switching the Reader's presentation without replacing its text.
 * Scope: Device settings, reading-passage anchoring, and immersive keyboard and focus behavior.
 * Does NOT belong: Synthesis, chapter navigation internals, or live browser rendering.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { saveDeviceSetting } from '@/lib/deviceSettings';
import { documentDetail, mockReaderApi, renderWithApp } from '@/test/render';
import ReaderPage from './ReaderPage';

async function openReader() {
  const user = userEvent.setup();
  const doc = documentDetail();
  mockReaderApi(doc);
  const view = renderWithApp(
    <main>
      <ReaderPage />
    </main>,
    { path: '/read/:documentId', route: `/read/${doc.id}` },
  );
  const sentence = await screen.findByText('Sentence 2.');
  return { ...view, user, sentence };
}

it('restores Reader focus and persists the page preferences shared with the ordinary Reader', async () => {
  const { user, sentence, container, unmount } = await openReader();
  const entry = screen.getByRole('button', { name: 'Immersive reading mode' });
  await user.click(entry);
  const trigger = screen.getByRole('button', { name: 'Reading controls' });
  expect(trigger).toHaveFocus();
  expect(screen.getByRole('progressbar', { name: 'Listening progress' })).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Reading preferences' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Reading preferences' }));
  await user.selectOptions(dialog.getByLabelText('Reading appearance'), 'sepia');
  await user.selectOptions(dialog.getByLabelText('Text width'), 'narrow');
  await user.selectOptions(dialog.getByLabelText('Paragraph spacing'), 'relaxed');
  await user.selectOptions(dialog.getByLabelText('Typeface'), 'sans');
  await user.click(dialog.getByRole('checkbox', { name: 'Indent paragraphs in this book' }));
  await user.keyboard('{Escape}');

  expect(screen.queryByRole('dialog')).toBeNull();
  expect(container.querySelector('[data-immersive-reader]')).toHaveAttribute(
    'data-reading-appearance',
    'sepia',
  );
  expect(sentence.closest('.reader-text')).toHaveAttribute('data-typeface', 'sans');
  expect(sentence.closest('p')).toHaveClass('indent-[1.5em]');
  expect(screen.getByText('Sentence 2.')).toBe(sentence);

  await user.click(trigger);
  await user.click(screen.getByRole('button', { name: 'Hide reading toolbar' }));
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('progressbar', { name: 'Listening progress' })).toBeNull();

  unmount();
  const reopened = await openReader();
  const savedPage = reopened.container.querySelector('[data-immersive-reader]');
  expect(savedPage).toHaveAttribute('data-reading-appearance', 'sepia');
  expect(savedPage).toHaveAttribute('data-reading-width', 'narrow');
  expect(savedPage).toHaveAttribute('data-paragraph-spacing', 'relaxed');
  const reopenedTrigger = screen.getByRole('button', { name: 'Reading controls' });
  expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
  await reopened.user.click(reopenedTrigger);
  await reopened.user.click(screen.getByRole('button', { name: 'Show reading toolbar' }));
  expect(reopenedTrigger).toHaveFocus();
  await reopened.user.click(reopenedTrigger);
  await reopened.user.keyboard('{Escape}');
  expect(reopenedTrigger).toHaveAttribute('aria-expanded', 'false');
  await reopened.user.keyboard('{Escape}');
  expect(screen.getByRole('button', { name: 'Immersive reading mode' })).toHaveFocus();
  expect(reopened.sentence.closest('.reader-text')).toHaveAttribute('data-typeface', 'sans');
});

it('uses safe page settings for unrecognized saved values', async () => {
  saveDeviceSetting('ttsnative.reader.immersive', true);
  saveDeviceSetting('ttsnative.reader.immersive.appearance', 4);
  saveDeviceSetting('ttsnative.reader.immersive.width', 'removed');
  const { container } = await openReader();
  const page = container.querySelector('[data-immersive-reader]');
  expect(page).toHaveAttribute('data-reading-appearance', 'app');
  expect(page).toHaveAttribute('data-reading-width', 'standard');
  expect(page).toHaveAttribute('data-paragraph-spacing', 'normal');
});

it('keeps the same passage at its viewport offset when the Reader reflows', async () => {
  const { user, sentence } = await openReader();
  const main = screen.getByRole('main');
  const column = sentence.closest('.reader-text')!;
  const immersive = () => Boolean(sentence.closest('[data-immersive-reader]'));
  const rect = (top: number, height: number) => new DOMRect(45, top, 280, height);
  vi.spyOn(main, 'getBoundingClientRect').mockImplementation(() => rect(immersive() ? 0 : 40, 300));
  vi.spyOn(column, 'getBoundingClientRect').mockReturnValue(rect(-160, 800));
  vi.spyOn(sentence, 'getBoundingClientRect').mockImplementation(() =>
    rect(immersive() ? 160 : 100, 28),
  );
  const hitTest = vi.fn().mockReturnValueOnce(column).mockReturnValue(sentence);
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hitTest });
  main.scrollTop = 220;
  try {
    await user.click(screen.getByRole('button', { name: 'Immersive reading mode' }));
    expect(hitTest).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Sentence 2.')).toBe(sentence);
    expect(main.scrollTop).toBe(320);
    await user.keyboard('{Escape}');
    expect(main.scrollTop).toBe(220);
  } finally {
    Reflect.deleteProperty(document, 'elementFromPoint');
    vi.restoreAllMocks();
  }
});
