// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Regressions for switching the Reader's presentation without replacing its text.
 * Scope: Device settings, reading-passage anchoring, and immersive keyboard and focus behavior.
 * Does NOT belong: Synthesis, chapter navigation internals, or live browser rendering.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { saveDeviceSetting } from '@/lib/deviceSettings';
import { documentDetail, mockReaderApi, renderWithApp } from '@/test/render';
import ReaderPage from './ReaderPage';

afterEach(() => {
  delete document.documentElement.dataset.theme;
  document.documentElement.classList.remove('dark');
});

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

async function openFullscreenControls() {
  const reader = await openReader();
  await reader.user.click(screen.getByRole('button', { name: 'Immersive reading mode' }));
  await reader.user.click(screen.getByRole('button', { name: 'Reading controls' }));
  const controls = within(screen.getByRole('group', { name: 'Reader actions' }));
  await reader.user.click(controls.getByRole('button', { name: 'Enter fullscreen' }));
  return { ...reader, controls };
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
  await user.selectOptions(dialog.getByLabelText('App theme'), 'sepia');
  await user.click(dialog.getByText('Page and chapter layout', { exact: true }));
  await user.selectOptions(dialog.getByLabelText('Reading width'), 'narrow');
  await user.selectOptions(dialog.getByLabelText('Paragraph spacing'), 'relaxed');
  await user.click(dialog.getByRole('radio', { name: 'Sans serif' }));
  await user.click(dialog.getByRole('checkbox', { name: 'Indent paragraphs in this book' }));
  await user.keyboard('{Escape}');

  expect(screen.queryByRole('dialog')).toBeNull();
  expect(container.querySelector('[data-immersive-reader]')).not.toBeNull();
  expect(document.documentElement).toHaveAttribute('data-theme', 'sepia');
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
  const savedProse = reopened.sentence.closest<HTMLElement>('.reader-text')!;
  expect(localStorage.getItem('ltts.theme')).toBe('sepia');
  expect(savedProse.style.getPropertyValue('--reader-column')).toBe('54ch');
  expect(savedProse.style.getPropertyValue('--reader-paragraph-space')).toBe('1.45em');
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
  expect(reopened.sentence.closest('.reader-text')).toBe(savedProse);
  expect(savedProse).toHaveAttribute('data-typeface', 'sans');
});

it('uses shared reading defaults for unrecognized saved values', async () => {
  saveDeviceSetting('ttsnative.reader.immersive', true);
  saveDeviceSetting('ltts.readingText', { column: 'removed', paragraphs: 'removed' });
  const { sentence } = await openReader();
  const prose = sentence.closest<HTMLElement>('.reader-text')!;
  expect(prose.style.getPropertyValue('--reader-column')).toBe('68ch');
  expect(prose.style.getPropertyValue('--reader-paragraph-space')).toBe(
    'var(--reader-theme-paragraph-space, 1.1em)',
  );
});

it('keeps a book’s typography separate from device defaults and playback highlighting', async () => {
  saveDeviceSetting('ttsnative.reader.immersive', true);
  saveDeviceSetting('ltts.readingText', { size: 'large', column: 'wide' });
  const { user, sentence } = await openReader();
  const prose = sentence.closest<HTMLElement>('.document-prose')!;
  const paragraph = sentence.closest('p');
  await user.click(screen.getByRole('button', { name: 'Reading preferences' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Reading preferences' }));
  const layout = () => dialog.getByText('Page and chapter layout', { exact: true });
  const override = dialog.getByRole('switch', { name: 'Customize appearance for this book' });

  await user.click(layout());
  await user.selectOptions(dialog.getByLabelText('First-line indentation'), 'first-line');
  expect(paragraph).toHaveClass('indent-[1.5em]');
  await user.click(override);
  expect(dialog.getByText('Uses this book’s layout on this device.')).toBeVisible();
  expect(dialog.getByRole('radio', { name: 'Large' })).toBeChecked();
  expect(dialog.queryByLabelText('First-line indentation')).toBeNull();
  await user.selectOptions(dialog.getByLabelText('Reading width'), 'narrow');
  expect(prose.style.getPropertyValue('--reader-column')).toBe('54ch');
  expect(localStorage.getItem('ltts.readingText')).toContain('"column":"wide"');
  const current = prose.querySelector('[aria-current="true"]');
  expect(current).toHaveAttribute('data-active', 'true');
  await user.selectOptions(dialog.getByLabelText('Playback highlighting'), 'off');
  expect(current).toHaveAttribute('data-active', 'false');

  await user.click(override);
  expect(prose.style.getPropertyValue('--reader-column')).toBe('84ch');
  expect(dialog.getByLabelText('Playback highlighting')).toHaveValue('off');
  expect(prose.contains(sentence)).toBe(true);
});

it('offers a GitHub report when fullscreen is refused and leaves the compact Reader open', async () => {
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
  Object.defineProperty(document.documentElement, 'requestFullscreen', {
    configurable: true,
    value: vi.fn().mockRejectedValue(new DOMException('Fullscreen denied', 'NotAllowedError')),
  });
  try {
    const { controls, sentence } = await openFullscreenControls();
    const failure = within(await controls.findByRole('alert'));
    expect(failure.getByText('Fullscreen is unavailable in this window.')).toBeVisible();
    expect(failure.getByRole('link', { name: 'Report on GitHub' })).toHaveAttribute(
      'href',
      expect.stringContaining('/carsonmcrae/ttsnative/issues/new?'),
    );
    expect(screen.getByRole('progressbar', { name: 'Listening progress' })).toBeVisible();
    expect(screen.getByText('Sentence 2.')).toBe(sentence);
  } finally {
    Reflect.deleteProperty(document, 'fullscreenEnabled');
    Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
  }
});

it('keeps the Reader open when fullscreen exit fails, then returns home on retry', async () => {
  let full: Element | null = null;
  const exit = vi.fn(async () => {
    full = null;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  Object.defineProperties(document, {
    fullscreenEnabled: { configurable: true, value: true },
    fullscreenElement: { configurable: true, get: () => full },
    exitFullscreen: { configurable: true, value: exit },
  });
  Object.defineProperty(document.documentElement, 'requestFullscreen', {
    configurable: true,
    value: vi.fn(async () => {
      full = document.documentElement;
      document.dispatchEvent(new Event('fullscreenchange'));
    }),
  });
  try {
    const { user, sentence } = await openFullscreenControls();
    expect(screen.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();

    const home = screen.getByRole('link', { name: 'TTSNative Home' });
    fireEvent.click(home, { ctrlKey: true });
    expect(exit).not.toHaveBeenCalled();
    exit.mockRejectedValueOnce(new DOMException('Exit denied', 'NotAllowedError'));
    await user.click(screen.getByRole('button', { name: 'Exit immersive reading mode' }));
    expect(await screen.findByText('Fullscreen is unavailable in this window.')).toBeVisible();
    expect(screen.getByText('Sentence 2.')).toBe(sentence);
    expect(screen.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();

    exit.mockRejectedValueOnce(new DOMException('Exit denied', 'NotAllowedError'));
    await user.click(home);
    expect(await screen.findByText('Fullscreen is unavailable in this window.')).toBeVisible();
    expect(screen.getByText('Sentence 2.')).toBe(sentence);
    expect(screen.getByRole('button', { name: 'Reading controls' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    await user.click(home);
    expect(exit).toHaveBeenCalledTimes(3);
    expect(screen.queryByText('Sentence 2.')).not.toBeInTheDocument();
  } finally {
    for (const property of ['fullscreenEnabled', 'fullscreenElement', 'exitFullscreen']) {
      Reflect.deleteProperty(document, property);
    }
    Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
  }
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

it('navigates sections, adjusts and resets zoom, and dismisses controls outside the panel', async () => {
  const { user, sentence } = await openReader();
  await user.click(screen.getByRole('button', { name: 'Immersive reading mode' }));
  const previous = screen.getByRole('button', { name: 'Previous section' });
  const next = screen.getByRole('button', { name: 'Next section' });
  expect(previous).toBeDisabled();
  await user.click(next);
  await screen.findByText('Sentence 4.');
  expect(next).toBeDisabled();
  await user.click(previous);
  await screen.findByText('Sentence 2.');

  const controls = screen.getByRole('button', { name: 'Reading controls' });
  await user.click(controls);
  await user.click(screen.getByRole('button', { name: 'Zoom in' }));
  expect(screen.getByRole('button', { name: 'Reset reading zoom' })).toHaveTextContent('110%');
  await user.click(screen.getByRole('button', { name: 'Zoom out' }));
  expect(screen.getByRole('button', { name: 'Reset reading zoom' })).toHaveTextContent('100%');
  await user.click(screen.getByRole('button', { name: 'Show audio player' }));
  await user.click(screen.getByRole('button', { name: 'Hide audio player' }));
  fireEvent.pointerDown(screen.getByRole('heading', { name: 'The Lighthouse' }));
  expect(controls).toHaveAttribute('aria-expanded', 'false');
  await user.click(controls);
  await user.click(screen.getByRole('button', { name: 'Exit immersive reading mode' }));
  expect(screen.getByRole('button', { name: 'Immersive reading mode' })).toHaveFocus();
  expect(screen.getByText('Sentence 2.').textContent).toBe(sentence.textContent);
});

it('keeps compact playback controls in sync with the actual media clock', async () => {
  const { user, media } = await openReader();
  await user.click(screen.getByRole('button', { name: 'Immersive reading mode' }));
  const progress = screen.getByRole('progressbar', { name: 'Listening progress' });
  expect(progress).toHaveAttribute('value', '0');
  await user.click(screen.getByRole('button', { name: 'Play' }));
  const pause = await screen.findByRole('button', { name: 'Pause' });
  act(() => {
    media.currentTime = 1;
    media.emit('timeupdate');
  });
  expect(Number(progress.getAttribute('value'))).toBeGreaterThan(0);
  await user.click(pause);
  expect(screen.getByRole('button', { name: 'Play' })).toBeVisible();
});

it('opens the shared contents and search dialogs without leaving immersive mode', async () => {
  const { user, container } = await openReader();
  await user.click(screen.getByRole('button', { name: 'Immersive reading mode' }));
  await user.click(screen.getByRole('button', { name: 'Contents' }));
  const contents = await screen.findByRole('dialog', { name: 'Contents' });
  await user.click(within(contents).getByRole('button', { name: /Chapter Two/ }));
  expect(await screen.findByText('Sentence 4.')).toBeVisible();
  expect(screen.queryByRole('dialog', { name: 'Contents' })).toBeNull();

  await user.click(screen.getByRole('button', { name: 'Reading controls' }));
  await user.click(screen.getByRole('button', { name: 'Find in book' }));
  const search = await screen.findByRole('dialog', { name: 'Search this document' });
  expect(search).toBeVisible();
  await user.keyboard('{Escape}');
  expect(container.querySelector('[data-immersive-reader]')).toBeInTheDocument();
  expect(screen.getByText('Sentence 4.')).toBeVisible();
});

it('shows compact playback recovery when the full audio player is hidden', async () => {
  const { user, media } = await openReader();
  await user.click(screen.getByRole('button', { name: 'Immersive reading mode' }));
  media.play.mockRejectedValueOnce(new Error('Output disconnected'));
  await user.click(screen.getByRole('button', { name: 'Play' }));
  expect(await screen.findByRole('button', { name: 'Retry' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Reading controls' }));
  await user.click(screen.getByRole('button', { name: 'Show audio player' }));
  expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Hide audio player' }));
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('button', { name: 'Pause' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
});
