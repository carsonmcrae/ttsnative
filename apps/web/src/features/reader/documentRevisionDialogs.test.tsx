// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise accessible paragraph editing and revision history in loading and conflict states.
 * Scope: Source selection, stale drafts, cancellation, restore scope, and the confirmation flow.
 * Does NOT belong: Server-side persistence or playback remapping.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { EditorState } from '@/api/types';
import { documentDetail, sectionText } from '@/test/render';
import { DocumentEditDialog } from './DocumentEditDialog';
import { DocumentHistoryDialog } from './DocumentHistoryDialog';
import { readerPassages } from './readerPassages';

const doc = documentDetail();
const section = doc.sections[0]!;
const segments = sectionText(doc, 0).segments;
const long = 'A long reading passage. '.repeat(8);
const passages = readerPassages([
  { ...segments[0]!, text: long, paragraphIndex: 0 },
  { ...segments[0]!, index: 1, paragraphIndex: 1, text: 'Next.' },
]);
const entry = {
  version: 1,
  sectionIndex: 0,
  paragraphIndex: 0,
  before: 'Cat.',
  after: 'Cat ran.',
  indentationChanged: false,
  active: true,
  action: 'edit' as const,
  createdAt: '2026-11-29T12:00:00Z',
};
const edited: EditorState = {
  version: 2,
  hasSource: true,
  history: [{ ...entry, version: 2, action: 'undo', active: false }, entry],
};

function editDialogProps() {
  return {
    section,
    passages,
    error: null,
    loadingError: null,
    busy: false,
    onRetry: vi.fn(),
    onSave: vi.fn(),
    onClose: vi.fn(),
  };
}

describe('editing while the reader changes', () => {
  it('keeps the editor open when the pending save receives a close request', async () => {
    const user = userEvent.setup();
    const props = { ...editDialogProps(), version: 0, selection: null };
    const view = render(<DocumentEditDialog {...props} busy />);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(props.onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Edit reading text' })).toBeVisible();
    view.rerender(<DocumentEditDialog {...props} />);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it('can undo and redo first-line indentation without changing the reading text', async () => {
    const user = userEvent.setup();
    const paragraphs = readerPassages([
      { ...segments[0]!, paragraphIndex: 0, kind: 'paragraph', text: long },
    ]);
    const props = {
      ...editDialogProps(),
      passages: paragraphs,
      selection: { passage: paragraphs[0]!, start: 0, end: 0 },
      version: 0,
    };
    render(<DocumentEditDialog {...props} />);
    const field = screen.getByLabelText<HTMLTextAreaElement>('Reading text');
    const save = screen.getByRole('button', { name: 'Save edit' });
    await waitFor(() => expect(field).toHaveFocus());
    expect(save).toBeDisabled();
    expect(fireEvent.keyDown(field, { key: 'Tab', isComposing: true })).toBe(true);
    expect(field).not.toHaveClass('indent-[1.5em]');
    await user.tab();
    expect(field).toHaveFocus();
    expect(field).toHaveClass('indent-[1.5em]');
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 0]);
    await user.tab();
    expect(field).toHaveValue(long);
    await user.keyboard('{Control>}z{/Control}');
    expect(field).not.toHaveClass('indent-[1.5em]');
    expect(save).toBeDisabled();
    await user.keyboard('{Control>}y{/Control}');
    expect(field).toHaveClass('indent-[1.5em]');
    fireEvent.input(field, { target: { value: long + ' temporary' }, inputType: 'insertText' });
    fireEvent.input(field, { target: { value: long }, inputType: 'historyUndo' });
    expect(field).toHaveValue(long);
    expect(field).toHaveClass('indent-[1.5em]');
    field.setSelectionRange(2, 7, 'backward');
    await user.tab({ shift: true });
    expect(field).not.toHaveClass('indent-[1.5em]');
    expect(field).toHaveValue(long);
    expect([field.selectionStart, field.selectionEnd, field.selectionDirection]).toEqual([
      2,
      7,
      'backward',
    ]);
    await user.tab();
    await user.click(save);
    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ text: long, indentation: 'indent' }),
    );
  });

  it('leaves Tab available for navigation when editing a heading', async () => {
    const user = userEvent.setup();
    const props = editDialogProps();
    const heading = readerPassages([
      { ...segments[0]!, paragraphIndex: 0, kind: 'heading', text: 'A heading' },
    ]);
    render(<DocumentEditDialog {...props} passages={heading} selection={null} version={0} />);
    const field = screen.getByLabelText<HTMLTextAreaElement>('Reading text');
    await user.click(field);
    await user.tab();
    expect(field).not.toHaveFocus();
    expect(field).toHaveValue('A heading');
    fireEvent.change(field, { target: { value: 'A revised heading' } });
    await user.click(field);
    await user.keyboard('{Escape}');
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'A heading' } });
    await user.keyboard('{Escape}');
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it('releases captured Tab after Escape while the reading text is focused', async () => {
    const user = userEvent.setup();
    const props = editDialogProps();
    const paragraphs = readerPassages([
      { ...segments[0]!, paragraphIndex: 0, kind: 'paragraph', text: 'A paragraph.' },
    ]);
    render(<DocumentEditDialog {...props} passages={paragraphs} selection={null} version={0} />);
    const field = screen.getByLabelText('Reading text');
    await user.click(field);
    await user.keyboard('{Escape}');
    expect(field).toHaveFocus();
    expect(props.onClose).not.toHaveBeenCalled();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('focuses the selected range and retains a stale draft for copying', async () => {
    const user = userEvent.setup();
    const props = {
      ...editDialogProps(),
      selection: { passage: passages[0]!, start: 2, end: 6 },
      version: 0,
    };
    const view = render(<DocumentEditDialog {...props} />);
    const field = screen.getByLabelText<HTMLTextAreaElement>('Reading text');
    await waitFor(() => expect(field).toHaveFocus());
    expect([field.selectionStart, field.selectionEnd]).toEqual([2, 6]);
    expect(screen.getByRole('option', { name: /…$/ })).toBeInTheDocument();
    view.rerender(<DocumentEditDialog {...props} error={new Error('Save problem')} />);
    expect(screen.queryByRole('button', { name: 'Copy unsaved edit' })).not.toBeInTheDocument();
    view.rerender(<DocumentEditDialog {...props} />);
    fireEvent.change(field, { target: { value: 'My draft' } });
    view.rerender(<DocumentEditDialog {...props} version={1} />);
    expect(screen.getByText(/Copy any unsaved text/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save edit' })).toBeDisabled();
    expect(field).toHaveValue('My draft');
    const copy = screen.getByRole('button', { name: 'Copy unsaved edit' });
    await user.click(copy);
    expect(await screen.findByText('Edit copied.')).toBeVisible();
    expect(await navigator.clipboard.readText()).toBe('My draft');
    const denyClipboard = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValueOnce(new Error('Clipboard blocked'));
    await user.click(copy);
    expect(
      await screen.findByText('Copy the selected text with your copy shortcut.'),
    ).toBeVisible();
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'My draft'.length]);
    denyClipboard.mockRestore();
    view.rerender(<DocumentEditDialog {...props} busy />);
    await user.keyboard('{Escape}');
    expect(props.onClose).not.toHaveBeenCalled();
    view.rerender(<DocumentEditDialog {...props} error={new Error('Save problem')} />);
    expect(screen.getByText('Save problem')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Report on GitHub' })).toBeVisible();
    await user.keyboard('{Escape}');
    expect(props.onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onClose).toHaveBeenCalledOnce();
    expect(props.onSave).not.toHaveBeenCalled();
  });
  it('reports load errors, retries, and tolerates a paragraph disappearing from the picker', async () => {
    const user = userEvent.setup();
    const props = {
      ...editDialogProps(),
      selection: null,
      version: undefined,
    };
    const view = render(<DocumentEditDialog {...props} />);
    expect(screen.getByText('Loading paragraph text…')).toBeVisible();
    view.rerender(
      <DocumentEditDialog
        {...props}
        version={0}
        passages={[]}
        loadingError={new Error('Unavailable')}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(props.onRetry).toHaveBeenCalledOnce();
    view.rerender(<DocumentEditDialog {...props} version={0} />);
    const select = screen.getByLabelText<HTMLSelectElement>('Paragraph');
    select.add(new Option('Removed from this section', '999'));
    fireEvent.change(select, { target: { value: '999' } });
    expect(screen.getByLabelText('Reading text')).toHaveValue(long);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onClose).toHaveBeenCalled();
  });
  it('shows recovery, diffs, and verifies which scope a bulk restore will change', async () => {
    const user = userEvent.setup();
    const props = {
      sections: doc.sections,
      sectionIndex: 0,
      editor: undefined,
      loadingError: null,
      error: null,
      busy: false,
      onRetry: vi.fn(),
      onRestore: vi.fn(),
      onClose: vi.fn(),
    };
    const view = render(<DocumentHistoryDialog {...props} />);
    expect(screen.getByText('Loading edit history…')).toBeVisible();
    view.rerender(<DocumentHistoryDialog {...props} loadingError={new Error('Unavailable')} />);
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(props.onRetry).toHaveBeenCalled();
    view.rerender(
      <DocumentHistoryDialog {...props} editor={{ version: 0, history: [], hasSource: false }} />,
    );
    expect(screen.getByText('No edits yet.')).toBeVisible();
    view.rerender(
      <DocumentHistoryDialog {...props} editor={edited} error={new Error('Edit overlaps')} />,
    );
    expect(screen.getByText('Edit overlaps')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Restore this section' }));
    expect(screen.getByRole('dialog', { name: 'Restore this section?' })).toBeVisible();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Edit history' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Restore this section' }));
    await user.click(screen.getByRole('button', { name: 'Restore section' }));
    expect(props.onRestore).toHaveBeenLastCalledWith(
      { expectedVersion: 2, sectionIndex: 0 },
      expect.any(Function),
    );
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Restore original' }));
    view.rerender(<DocumentHistoryDialog {...props} editor={edited} busy />);
    await user.keyboard('{Escape}');
    expect(
      screen.getByRole('dialog', { name: 'Restore the original reading text?' }),
    ).toBeVisible();
    view.rerender(<DocumentHistoryDialog {...props} />);
    await user.click(screen.getByRole('button', { name: 'Restore document' }));
    expect(props.onRestore).toHaveBeenCalledTimes(1);
    view.rerender(
      <DocumentHistoryDialog
        {...props}
        editor={edited}
        onRestore={(request, done) => {
          props.onRestore(request);
          done?.();
        }}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Restore document' }));
    expect(props.onRestore).toHaveBeenLastCalledWith({ expectedVersion: 2 });
    await user.keyboard('{Escape}');
    expect(props.onClose).toHaveBeenCalled();
  });
});
