// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check that basic chapter formatting preserves manuscript text and selection.
 * Scope: Inline markers, line markers, the draft limit and unavailable editor controls.
 * Does NOT belong: Markdown rendering, exports, or persistent manuscript storage.
 */
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { useWritingAppearance } from '@/lib/writingAppearance';
import { stubDictation } from '@/test/dictation';
import { ChapterMarkdownField, ChapterTextField } from './ChapterTextField';
import { CHAPTER_TEXT_LIMIT } from './manuscriptData';

function openChapter(initial: string) {
  function Draft() {
    const [text, setText] = useState(initial);
    return <ChapterMarkdownField value={text} onChange={setText} />;
  }
  render(<Draft />);
  return {
    user: userEvent.setup(),
    field: screen.getByLabelText<HTMLTextAreaElement>('Chapter text'),
  };
}

function action(name: string) {
  return within(screen.getByRole('group', { name: 'Chapter formatting' })).getByRole('button', {
    name,
  });
}

it('restyles the live visual and Markdown editors without applying manuscript formatting', async () => {
  const update = vi.fn();
  const { result } = renderHook(useWritingAppearance);
  const { container } = render(<ChapterTextField value="A quiet night" onChange={update} />);
  const canvas = container.querySelector<HTMLElement>('.writing-desk-text')!;
  const visual = screen.getByRole('textbox', { name: 'Chapter text' });
  act(() => result.current[1]({ canvas: 'paper', size: 'xlarge', width: 'narrow' }));
  expect(canvas).toHaveAttribute('data-writing-canvas', 'paper');
  expect(canvas.style.getPropertyValue('--writing-size')).toBe('1.4rem');
  expect(canvas.style.getPropertyValue('--writing-width')).toBe('52ch');
  expect(screen.getByRole('textbox', { name: 'Chapter text' })).toBe(visual);
  expect(visual).toHaveTextContent('A quiet night');

  await userEvent.setup().click(screen.getByRole('button', { name: 'Markdown source' }));
  const source = screen.getByRole('textbox', { name: 'Chapter text' });
  expect(source).toHaveValue('A quiet night');
  expect(source.closest('.writing-desk-text')).toBe(canvas);
  act(() => result.current[2]());
  expect(canvas).toHaveAttribute('data-writing-canvas', 'theme');
  expect(source).toHaveValue('A quiet night');
  expect(update).not.toHaveBeenCalled();
});

it('bolds selected words without moving surrounding whitespace and restores the selection', async () => {
  const { user, field } = openChapter('A quiet night');
  field.focus();
  field.setSelectionRange(1, 8, 'backward');
  await user.click(action('Bold'));

  expect(field).toHaveValue('A **quiet** night');
  expect(field).toHaveFocus();
  expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe('quiet');
  expect(field.selectionDirection).toBe('backward');
});

it('allows keyboard formatting and leaves the caret between the italic markers', async () => {
  const { user, field } = openChapter('A night');
  field.setSelectionRange(2, 2);
  action('Italic').focus();
  await user.keyboard('{Enter}');

  expect(field).toHaveValue('A **night');
  expect(field).toHaveFocus();
  expect(field.selectionStart).toBe(3);
  expect(field.selectionEnd).toBe(3);
  await user.keyboard('still');
  expect(field).toHaveValue('A *still*night');
});

it('adds a heading to the current line without adding duplicate markers', async () => {
  const { user, field } = openChapter('\nOld line\nA title');
  field.setSelectionRange(10, 10);
  await user.click(action('Heading'));

  expect(field).toHaveValue('\nOld line\n## A title');
  expect(field.selectionStart).toBe(13);
  await user.click(action('Heading'));
  expect(field).toHaveValue('\nOld line\n## A title');
  expect(field.selectionEnd).toBe(13);
});

it('formats the selected lines without changing blank lines, existing bullets or the next line', async () => {
  const source = 'intro\none\n\n- two\nlast\noutro';
  const { user, field } = openChapter(source);
  field.setSelectionRange(source.indexOf('one'), source.indexOf('outro'));
  await user.click(action('List'));

  expect(field).toHaveValue('intro\n- one\n\n- two\n- last\noutro');
  expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe(
    'one\n\n- two\n- last\n',
  );
});

it('keeps the chapter intact and returns focus when the markers exceed the limit', async () => {
  const original = 'a'.repeat(CHAPTER_TEXT_LIMIT - 1);
  const { user, field } = openChapter(original);
  field.setSelectionRange(0, 1);
  await user.click(action('Bold'));

  expect(field).toHaveValue(original);
  expect(field).toHaveFocus();
  expect(field.selectionEnd).toBe(1);
  expect(screen.getByRole('status', { name: 'Chapter length status' })).toHaveTextContent(
    'Remove some text',
  );
  fireEvent.change(field, { target: { value: 'Room to format.' } });
  expect(screen.getByRole('status', { name: 'Chapter length status' })).toHaveTextContent(
    'Plain text and Markdown',
  );
});

it('disables the field and formatting actions while edits are unavailable', () => {
  const update = vi.fn();
  render(<ChapterMarkdownField value="A draft" disabled onChange={update} />);

  expect(screen.getByLabelText('Chapter text')).toBeDisabled();
  for (const name of ['Bold', 'Italic', 'Heading', 'List']) expect(action(name)).toBeDisabled();
  expect(update).not.toHaveBeenCalled();
});

it('appends a transcript and keeps the existing chapter when more text would exceed the limit', async () => {
  stubDictation('New sentence.');
  try {
    const { user, field } = openChapter('A draft.\n\n');
    field.setSelectionRange(field.value.length, field.value.length);
    await user.click(screen.getByRole('button', { name: 'Dictate' }));
    expect(field).toHaveValue('A draft.\n\nNew sentence.');
    expect(field.selectionStart).toBe(field.value.length);
    expect(field.selectionEnd).toBe(field.value.length);
    field.focus();
    field.setSelectionRange(2, 2);
    await user.keyboard('fresh ');
    expect(field).toHaveValue('A fresh draft.\n\nNew sentence.');
    expect(field.selectionStart).toBe(8);
    await user.click(screen.getByRole('button', { name: 'Stop dictation' }));
    const full = 'a'.repeat(CHAPTER_TEXT_LIMIT);
    fireEvent.change(field, { target: { value: full } });
    await user.click(screen.getByRole('button', { name: 'Dictate' }));
    expect(field).toHaveValue(full);
    expect(screen.getByRole('status', { name: 'Chapter length status' })).toHaveTextContent(
      'Remove some text',
    );
  } finally {
    vi.unstubAllGlobals();
  }
});
