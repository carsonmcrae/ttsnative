// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify selection actions, device restrictions, and retry paths from the reader.
 * Scope: Actual selection ranges, query invalidation and document-tool routing.
 * Does NOT belong: Real synthesis or system print behavior.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { expect, it, vi } from 'vitest';
import { useDocumentComments, useDocumentEdit } from '@/api/documentEditorQueries';
import * as lan from '@/features/lan/LanIndicator';
import { documentDetail, json, mockReaderApi, renderWithApp } from '@/test/render';
import { ReaderDocumentTools, type DocumentTool } from './ReaderDocumentTools';
import { useDocumentTools } from './useDocumentTools';

const doc = documentDetail();
const base = '/api/documents/' + doc.id;
const original = { version: 0, hasSource: true, history: [] };
const failure = () => json({ error: { code: 'offline', message: 'Document unavailable.' } }, 503);
function ReaderTools({ tool }: { tool: DocumentTool }) {
  const comments = useDocumentComments(doc.id, true);
  return (
    <ReaderDocumentTools
      doc={doc}
      tool={tool}
      comments={comments}
      showIndicators
      onShowIndicators={vi.fn()}
      onCommentJump={vi.fn()}
      onClose={vi.fn()}
    />
  );
}

function SelectionActions({ missing, both = false }: { missing: boolean; both?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const tools = useDocumentTools({
    documentId: doc.id,
    viewed: 0,
    requested: null,
    textRoot: root,
    onBeforeOpen: vi.fn(),
    onClearRequest: vi.fn(),
  });
  return (
    <>
      {missing ? null : (
        <div ref={root}>
          <span data-index="0" className="reader-seg">
            Chapter One
          </span>
        </div>
      )}
      {tools.selectionActions(both ? [0, 1] : [0])}
      <button onClick={tools.contentComments?.open}>Contents comments</button>
      <output>{tools.activeTool?.mode}</output>
    </>
  );
}

it('makes selection actions available only within one paragraph and ignores a range lost before clicking', async () => {
  mockReaderApi(doc);
  const { unmount } = renderWithApp(<SelectionActions missing />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit selection' }));
  expect(screen.getByRole('status')).toHaveTextContent('');
  unmount();
  const host = renderWithApp(<SelectionActions missing={false} />);
  const edit = await screen.findByRole('button', { name: 'Edit selection' });
  fireEvent.click(edit);
  expect(screen.getByRole('status')).toHaveTextContent('');
  const line = screen.getByText('Chapter One');
  const range = document.createRange();
  range.selectNodeContents(line);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  fireEvent.mouseDown(edit);
  fireEvent.click(edit);
  expect(screen.getByRole('status')).toHaveTextContent('edit');
  fireEvent.click(screen.getByRole('button', { name: 'Contents comments' }));
  expect(screen.getByRole('status')).toHaveTextContent('comments');
  selection.removeAllRanges();
  host.unmount();
  const cross = renderWithApp(<SelectionActions missing={false} both />);
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.queryByRole('button', { name: 'Edit selection' })).toBeNull();
  cross.unmount();
  vi.spyOn(lan, 'onThisComputer').mockReturnValue(false);
  renderWithApp(<SelectionActions missing={false} />);
  fireEvent.click(screen.getByRole('button', { name: 'Contents comments' }));
  expect(screen.getByRole('status')).toHaveTextContent('');
});

it.each(['edit', 'comments'] as const)(
  'retries failed data from the reader %s dialog',
  async (mode) => {
    const user = userEvent.setup();
    let loads = 0;
    const key = mode === 'edit' ? 'editor' : 'comments';
    mockReaderApi(doc, {
      ['GET ' + base + '/' + key]: () =>
        ++loads === 1 ? failure() : mode === 'edit' ? original : [],
    });
    renderWithApp(
      <ReaderTools tool={{ mode, sectionIndex: 0, selection: null, requested: null }} />,
    );
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    if (mode === 'comments') expect(await screen.findByText(/No comments yet/)).toBeVisible();
    else expect(await screen.findByLabelText('Reading text')).toBeVisible();
    expect(loads).toBe(2);
  },
);

it('does not open a tool for a section that disappeared', async () => {
  mockReaderApi(doc, { ['GET ' + base + '/editor']: original });
  renderWithApp(<ReaderTools tool={{ mode: 'export', sectionIndex: 999 }} />);
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.queryByRole('dialog')).toBeNull();
});

function HistoryWrite() {
  const edit = useDocumentEdit(doc.id);
  return (
    <>
      <button onClick={() => edit.mutate({ mode: 'restore', body: { expectedVersion: 0 } })}>
        Restore everything
      </button>
      <output>{edit.status}</output>
    </>
  );
}
it('refreshes conflicting revisions, allows retry after failure, and invalidates every section on whole-book restore', async () => {
  const user = userEvent.setup();
  let n = 0;
  mockReaderApi(doc, {
    ['POST ' + base + '/edits/restore']: () =>
      ++n === 1
        ? json({ error: { code: 'stale_paragraph', message: 'Reload paragraph' } }, 409)
        : n === 2
          ? failure()
          : original,
  });
  const { queryClient } = renderWithApp(<HistoryWrite />);
  const key = ['documents', doc.id, 'sections', 1];
  queryClient.setQueryData(key, 'previous');
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const button = screen.getByRole('button', { name: 'Restore everything' });
  await user.click(button);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('error'));
  expect(invalidate).toHaveBeenCalled();
  await user.click(button);
  await waitFor(() => expect(n).toBe(2));
  await user.click(button);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('success'));
  expect(invalidate).toHaveBeenCalledWith(
    expect.objectContaining({ predicate: expect.any(Function) }),
  );
});
