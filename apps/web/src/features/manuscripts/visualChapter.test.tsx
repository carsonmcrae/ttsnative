// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check visual formatting and protect the manuscript's original Markdown.
 * Scope: Representable chapters, source-only fallback, and no-edit mode changes.
 * Does NOT belong: Server-side Markdown import or document downloads.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Editor } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { ChapterTextField } from './ChapterTextField';
import { prepareVisualChapter } from './chapterMarkdown';
import { CHAPTER_TEXT_LIMIT } from './manuscriptData';

it('renders supported prose as headings, emphasis, lists, paragraphs, and breaks', async () => {
  const source =
    '## Evening\n\nThe **lantern** dimmed.\nA *second* light.  \nThe fog lifted.\n\n- One\n- Two';
  const update = vi.fn();
  const user = userEvent.setup();
  render(<ChapterTextField value={source} onChange={update} />);
  const field = screen.getByRole('textbox', { name: 'Chapter text' });
  expect(within(field).getByRole('heading', { level: 2 })).toHaveTextContent('Evening');
  expect(within(field).getByText('lantern').tagName).toBe('STRONG');
  expect(within(field).getByText('second').tagName).toBe('EM');
  expect(within(field).getAllByRole('listitem')).toHaveLength(2);
  expect(field.querySelector('p')?.querySelectorAll('br')).toHaveLength(2);

  await user.click(screen.getByRole('button', { name: 'Markdown source' }));
  expect(screen.getByRole('textbox', { name: 'Chapter text' })).toHaveValue(source);
  await user.click(screen.getByRole('button', { name: 'Visual editor' }));
  expect(screen.getByRole('textbox', { name: 'Chapter text' })).toHaveAttribute(
    'contenteditable',
    'true',
  );
  expect(update).not.toHaveBeenCalled();
});

it.each([
  '---\ntitle: Secret\n---\n\nA paragraph.',
  '| Name | Entry |\n| --- | --- |\n| A | B |',
  '<img src="http://127.0.0.1:8301/private">',
  'A link with an [action](https://example.invalid).',
  '![](https://example.invalid/picture.jpg)',
  '- [ ] This is a task list',
  '~~Not supported visually~~',
])('preserves unsupported Markdown in the source editor (%s)', (source) => {
  expect(prepareVisualChapter(source)).toBeNull();
  render(<ChapterTextField value={source} onChange={vi.fn()} />);
  expect(screen.getByRole('button', { name: 'Visual editor' })).toBeDisabled();
  expect(screen.getByRole('textbox', { name: 'Chapter text' })).toHaveValue(source);
  expect(screen.getByText(/can’t safely convert/)).toBeVisible();
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
});

it('retains source when the editor converter is lossy or fails', () => {
  const source = '**The lantern**';
  const update = vi.fn();
  vi.spyOn(MarkdownManager.prototype, 'serialize')
    .mockReturnValueOnce('The lantern')
    .mockImplementationOnce(() => {
      throw new Error('Cannot serialize this document');
    });
  const { rerender } = render(<ChapterTextField value={source} onChange={update} />);
  expect(screen.getByRole('textbox', { name: 'Chapter text' })).toHaveValue(source);
  rerender(<ChapterTextField value={'## A new heading'} onChange={update} />);
  expect(screen.getByRole('textbox', { name: 'Chapter text' })).toHaveValue('## A new heading');
  expect(screen.getByRole('button', { name: 'Visual editor' })).toBeDisabled();
  expect(update).not.toHaveBeenCalled();
});

function richDraft(initial: string) {
  function Draft() {
    const [text, setText] = useState(initial);
    return <ChapterTextField value={text} onChange={setText} />;
  }
  const user = userEvent.setup();
  render(<Draft />);
  const field = screen.getByRole<HTMLElement & { editor: Editor }>('textbox', {
    name: 'Chapter text',
  });
  const click = (name: string) => user.click(screen.getByRole('button', { name }));
  return { field, editor: field.editor, click };
}

it('formats real content and supports undo and redo without exposing Markdown markers', async () => {
  const line = 'A quiet night';
  const { editor, field, click } = richDraft(line);
  act(() => {
    editor.commands.setTextSelection({ from: 1, to: line.length + 1 });
  });
  await click('Bold');
  expect(field.querySelector('strong')).toHaveTextContent(line);
  await click('Italic');
  expect(field.querySelector('em')).toHaveTextContent(line);
  await click('Heading');
  expect(within(field).getByRole('heading', { level: 2 })).toHaveTextContent(line);
  await click('Bulleted list');
  expect(field.querySelector('ul li')).toHaveTextContent(line);
  await click('Numbered list');
  expect(field.querySelector('ol li')).toHaveTextContent(line);
  await click('Undo');
  expect(field.querySelector('ol')).not.toBeInTheDocument();
  await click('Redo');
  expect(field.querySelector('ol li')).toHaveTextContent(line);
  await click('Markdown source');
  expect(screen.getByRole('textbox', { name: 'Chapter text' })).toHaveValue(
    '1. ***A quiet night***',
  );
});

it('treats pasted HTML as plain text and cancels dropped markup', () => {
  const { field } = richDraft('');
  const text = '<img src="https://example.invalid/private.jpg">';
  const clipboardData = { getData: vi.fn((mime: string) => (mime === 'text/plain' ? text : '')) };
  fireEvent.paste(field, { clipboardData });
  expect(clipboardData.getData).toHaveBeenCalledWith('text/plain');
  expect(field).toHaveTextContent(text);
  expect(field.querySelector('img')).not.toBeInTheDocument();
  fireEvent.paste(field, { clipboardData: { getData: () => '' } });
  expect(fireEvent.drop(field, { dataTransfer: clipboardData })).toBe(false);
});

it('rejects an oversized visual transaction while retaining every original character', () => {
  const original = 'x'.repeat(CHAPTER_TEXT_LIMIT - 1);
  const { editor, field } = richDraft(original);
  act(() => {
    editor.commands.insertContent('too long');
  });
  expect(field).toHaveTextContent(original);
  expect(screen.getByRole('status')).toHaveTextContent('exceed the chapter length limit');
});
