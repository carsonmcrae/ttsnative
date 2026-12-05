// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify private comment controls and document exports across retry, pending and completed states.
 * Scope: Section and paragraph anchors, view navigation, source download, and print previews.
 * Does NOT belong: Server-side parsing or printer drivers.
 */
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import type { CommentOut } from '@/api/types';
import { createQueryClient } from '@/app/App';
import { documentDetail, json, mockApi, sectionText } from '@/test/render';
import { DocumentCommentsDialog } from './DocumentCommentsDialog';
import { DocumentExportDialog } from './DocumentExportDialog';
import { readerPassages } from './readerPassages';

const doc = documentDetail({ title: '!?', fileType: 'paste' });
const path = '/api/documents/' + doc.id;
const section = doc.sections[0]!;
const passages = readerPassages(sectionText(doc, 0).segments);
const editor = { version: 0, history: [], hasSource: true };
const failure = json({ error: { code: 'failed', message: 'Try again later.' } }, 409);
const note: CommentOut = {
  id: 'note',
  sectionIndex: 0,
  paragraphIndex: null,
  segmentIndex: 0,
  detached: false,
  body: 'My note',
  quote: '',
  searchable: false,
  createdAt: '2026-11-29T12:00:00Z',
  updatedAt: null,
};
function dialog(element: ReactNode) {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  return render(element, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  return {
    promise: new Promise<T>((done) => {
      resolve = done;
    }),
    resolve: (value: T) => resolve(value),
  };
}
const commentsProps = {
  documentId: doc.id,
  comments: [note],
  loadingError: null,
  retry: vi.fn(),
  sections: doc.sections,
  section,
  passages,
  selection: null,
  requested: null,
  showIndicators: true,
  onShowIndicators: vi.fn(),
  onJump: vi.fn(),
  onClose: vi.fn(),
};

it('shows pending comments and retry, navigates a section note, and reports a missing linked note', async () => {
  const user = userEvent.setup();
  const view = dialog(<DocumentCommentsDialog {...commentsProps} comments={undefined} />);
  expect(screen.getByText('Loading comments…')).toBeVisible();
  view.rerender(
    <DocumentCommentsDialog
      {...commentsProps}
      comments={undefined}
      loadingError={new Error('Unavailable')}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(commentsProps.retry).toHaveBeenCalled();
  view.rerender(<DocumentCommentsDialog {...commentsProps} requested="gone" />);
  expect(screen.getByText('This comment is no longer available.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Go to passage' }));
  expect(commentsProps.onJump).toHaveBeenCalledWith(0, 0);
  expect(commentsProps.onClose).toHaveBeenCalled();
});

it('adds section and paragraph notes explicitly and retains a failed draft for retry', async () => {
  const user = userEvent.setup();
  const pending = deferred<Response>();
  let count = 0;
  const { calls } = mockApi({
    ['POST ' + path + '/comments']: () => (++count === 1 ? pending.promise : note),
  });
  const onClose = vi.fn();
  dialog(<DocumentCommentsDialog {...commentsProps} comments={[]} onClose={onClose} />);
  await user.click(screen.getByRole('button', { name: 'Add comment' }));
  await user.type(screen.getByLabelText('Comment'), 'Section observation');
  await user.click(screen.getByRole('button', { name: 'Save comment' }));
  await user.click(screen.getByLabelText('Include this comment in local search'));
  await user.keyboard('{Escape}');
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Include this comment in local search')).not.toBeChecked();
  await act(async () => pending.resolve(failure.clone()));
  expect(await screen.findByText('Try again later.')).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Comment location'), '0');
  await user.click(screen.getByRole('button', { name: 'Save comment' }));
  await screen.findByRole('dialog', { name: 'Document comments' });
  expect(
    calls
      .filter((c) => c.path === `${path}/comments`)
      .map((c) => JSON.parse(String(c.body)).paragraphIndex),
  ).toEqual([null, 0]);
  await user.click(screen.getByRole('button', { name: 'Add comment' }));
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await user.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledOnce();
});

it('rejects an oversized quote while leaving the underlying note draft readable', () => {
  const passage = { ...passages[0]!, text: '😀'.repeat(16001) };
  dialog(
    <DocumentCommentsDialog
      {...commentsProps}
      selection={{ passage, start: 0, end: passage.text.length }}
    />,
  );
  expect(screen.getByText(/Select a shorter passage/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Save comment' })).toBeDisabled();
});

it('downloads original bytes with a safe filename, and keeps a failed export retryable', async () => {
  const user = userEvent.setup();
  const busy = deferred<Response>();
  let n = 0;
  const { calls } = mockApi({
    ['GET ' + path + '/document-export']: () =>
      ++n === 1 ? busy.promise : new Response('source bytes'),
  });
  const props = { doc, editor: undefined, error: null, onRetry: vi.fn(), onClose: vi.fn() };
  const view = dialog(<DocumentExportDialog {...props} />);
  expect(screen.getByText('Loading document versions…')).toBeVisible();
  view.rerender(<DocumentExportDialog {...props} error={new Error('Offline')} />);
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(props.onRetry).toHaveBeenCalled();
  view.rerender(<DocumentExportDialog {...props} editor={{ ...editor, hasSource: false }} />);
  expect(screen.getByRole('option', { name: 'Original imported file' })).toBeDisabled();
  expect(screen.getByText(/imported file is unavailable/)).toBeVisible();
  view.rerender(<DocumentExportDialog {...props} editor={editor} />);
  await user.click(screen.getByRole('button', { name: 'Download' }));
  await user.click(screen.getByLabelText('Include private comments as Word comments'));
  expect(screen.getByLabelText('Include private comments as Word comments')).not.toBeChecked();
  await user.keyboard('{Escape}');
  expect(props.onClose).not.toHaveBeenCalled();
  await act(async () => busy.resolve(failure.clone()));
  expect(await screen.findByText('Try again later.')).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Format'), 'source');
  const names: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    names.push(this.download);
  });
  const revoke = vi.spyOn(URL, 'revokeObjectURL');
  await user.click(screen.getByRole('button', { name: 'Download' }));
  await screen.findByText('Download requested.');
  expect(names).toEqual(['Document.txt']);
  expect(Object.fromEntries(calls.at(-1)!.query)).toEqual({ format: 'source' });
  await waitFor(() => expect(revoke).toHaveBeenCalled(), { timeout: 2500 });

  const longName = 'a'.repeat(99) + '\u{10400}';
  view.rerender(
    <DocumentExportDialog {...props} doc={{ ...doc, title: `!${longName}over` }} editor={editor} />,
  );
  await user.click(screen.getByRole('button', { name: 'Download' }));
  await waitFor(() => expect(names).toEqual(['Document.txt', longName + '.txt']));
  await user.keyboard('{Escape}');
  expect(props.onClose).toHaveBeenCalledOnce();
});

it('opens print options for a loaded preview and returns to the export form', async () => {
  const user = userEvent.setup();
  mockApi({ ['GET ' + path + '/document-export']: () => new Response('<p>Printed résumé</p>') });
  dialog(
    <DocumentExportDialog
      doc={doc}
      editor={editor}
      error={null}
      onRetry={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await user.selectOptions(screen.getByLabelText('Format'), 'pdf');
  await user.click(screen.getByRole('button', { name: 'Preview PDF' }));
  const frame = await screen.findByTitle<HTMLIFrameElement>('Printable document');
  vi.spyOn(frame.contentWindow!, 'print').mockImplementation(() => {});
  fireEvent.load(frame);
  await user.click(screen.getByRole('button', { name: 'Open print options' }));
  expect(frame.contentWindow!.print).toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByRole('dialog', { name: 'Export document' })).toBeVisible();
});
