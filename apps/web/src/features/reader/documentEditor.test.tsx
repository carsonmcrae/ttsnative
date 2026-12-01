// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the reader's editing, private annotation and document-export interactions.
 * Scope: Revision preconditions, live index rebasing, selected-text offsets and detached notes.
 * Does NOT belong: Server journal and file-format round trips.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { exportKeys } from '@/api/exportQueries';
import type { CommentOut, EditorState, SectionContent } from '@/api/types';
import type { usePlayer } from '@/features/player/PlayerProvider';
import {
  documentDetail,
  mockReaderApi,
  PlayerSpy,
  renderWithApp,
  sectionText,
} from '@/test/render';
import { styles } from '@/test/styledReader';
import ReaderPage from './ReaderPage';

const book = documentDetail({
  segmentCount: 6,
  sections: [
    { index: 0, title: 'First chapter', startSegment: 0, segmentCount: 3 },
    { index: 1, title: 'Second chapter', startSegment: 3, segmentCount: 3 },
  ],
});
const endpoint = '/api/documents/' + book.id;
const stamp = '2026-11-18T10:00:00Z';
const original = 'Sentence 2. Sentence 3.';
const revised = 'Sentence corrected. Added sentence. Sentence 3.';
const firstVersion: EditorState = {
  hasSource: true,
  version: 1,
  history: [
    {
      version: 1,
      before: original,
      after: revised,
      createdAt: stamp,
      active: true,
      action: 'edit',
      sectionIndex: 0,
      paragraphIndex: 1,
    },
  ],
};
const initial: EditorState = { ...firstVersion, version: 0, history: [] };
const defaultComment: CommentOut = {
  id: 'note',
  body: 'Original personal note',
  searchable: false,
  createdAt: stamp,
  updatedAt: null,
  quote: '',
  paragraphIndex: 1,
  detached: false,
  sectionIndex: 0,
  segmentIndex: 1,
};

async function openEditor(suffix = '') {
  const player = { latest: null as ReturnType<typeof usePlayer> | null };
  const view = renderWithApp(
    <>
      <ReaderPage />
      <PlayerSpy onPlayer={(value) => (player.latest = value)} />
    </>,
    { path: '/read/:documentId', route: '/read/' + book.id + suffix },
  );
  const user = userEvent.setup();
  const controller = () => player.latest!.controller;
  await screen.findByRole('heading', { level: 1, name: book.title, hidden: true });
  return { user, controller, ...view };
}

describe('document reader tools', () => {
  it('saves a paragraph revision, rebases the paused sentence, and toggles the edit in history', async () => {
    let state = initial;
    const updated = documentDetail({
      ...book,
      segmentCount: 7,
      sections: [
        {
          ...book.sections[0]!,
          segmentCount: 4,
        },
        {
          ...book.sections[1]!,
          startSegment: 4,
        },
      ],
    });
    const { calls } = mockReaderApi(book, {
      ['GET ' + endpoint + '/editor']: () => state,
      ['GET ' + endpoint + '/styles']: styles(),
      ['GET ' + endpoint]: () => (state.history[0]?.active ? updated : book),
      ['GET ' + endpoint + '/sections/']: (url: URL) => {
        const section = Number(url.pathname.at(-1));
        const doc = state.history[0]?.active ? updated : book;
        const content = sectionText(doc, section);
        if (section === 0 && doc === updated) {
          content.segments[1]!.text = 'Sentence corrected.';
          content.segments[2]!.text = 'Added sentence.';
          content.segments[3]!.text = 'Sentence 3.';
        }
        return content;
      },
      ['POST ' + endpoint + '/edits']: () => (state = firstVersion),
      ['POST ' + endpoint + '/edits/restore']: () =>
        (state = {
          ...state,
          version: state.version + 1,
          history: [{ ...state.history[0]!, active: !state.history[0]?.active }],
        }),
    });
    const { user, controller } = await openEditor();
    await screen.findByText('Sentence 3.');
    await act(() => controller().seek(2));
    await user.click(screen.getByRole('button', { name: 'Edit text' }));
    const editor = within(await screen.findByRole('dialog', { name: 'Edit reading text' }));
    await user.selectOptions(await editor.findByLabelText('Paragraph'), '1');
    const field = editor.getByLabelText('Reading text');
    expect(field).toHaveValue(original);
    await user.clear(field);
    await user.paste(revised);
    await user.click(editor.getByRole('button', { name: 'Save edit' }));
    const payload = calls.find(({ path, method }) => path.endsWith('/edits') && method === 'POST');
    expect(JSON.parse(String(payload?.body))).toEqual({
      expectedVersion: 0,
      expectedText: original,
      sectionIndex: 0,
      paragraphIndex: 1,
      text: revised,
    });
    expect(await screen.findByText('Sentence corrected.')).toBeInTheDocument();
    expect(controller().getState()).toMatchObject({ status: 'paused', segmentIndex: 3 });
    expect(screen.getByText('Section 1 of 2 · First chapter')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Edit history' }));
    const history = within(await screen.findByRole('dialog', { name: 'Edit history' }));
    await user.click(await history.findByText('Edit · Version 1 · First chapter · Paragraph 2'));
    expect(history.getByText('Before this change')).toBeVisible();
    expect(history.getByText('After this change')).toBeVisible();
    await user.click(history.getByRole('button', { name: 'Undo edit' }));
    await user.click(await history.findByRole('button', { name: 'Redo edit' }));
    await waitFor(() => expect(history.getByRole('button', { name: 'Undo edit' })).toBeEnabled());
    const restores = calls.filter(
      ({ path, method }) => path.endsWith('/edits/restore') && method === 'POST',
    );
    expect(restores.map(({ body }) => JSON.parse(String(body)))).toEqual([
      { expectedVersion: 1, editId: 1 },
      { expectedVersion: 2, editId: 1 },
    ]);
  });

  it('anchors a selected repeated word after an emoji across a line break, then edits and removes the note', async () => {
    let notes: CommentOut[] = [];
    const content: SectionContent = sectionText(book, 0);
    content.segments[1]!.text = '😀 Repeat Repeat.';
    content.segments[1]!.boundary = 'line';
    content.segments[2]!.text = 'Again.';
    const { calls } = mockReaderApi(book, {
      ['GET ' + endpoint + '/sections/0']: content,
      ['GET ' + endpoint + '/comments']: () => notes,
      ['POST ' + endpoint + '/comments']: () => {
        notes = [
          { ...defaultComment, body: 'Note for revising', quote: 'Repeat.\nAgain', quoteOffset: 9 },
        ];
        return notes[0];
      },
      ['PATCH ' + endpoint + '/comments/note']: () => {
        notes = [{ ...notes[0]!, body: 'Changed note', searchable: true, updatedAt: stamp }];
        return notes[0];
      },
      ['DELETE ' + endpoint + '/comments/note']: () => {
        notes = [];
        return new Response(null, { status: 204 });
      },
    });
    const { user } = await openEditor();
    const repeat = await screen.findByRole('button', { name: '😀 Repeat Repeat.' });
    const again = screen.getByRole('button', { name: 'Again.' });
    const range = document.createRange();
    range.setStart(repeat.firstChild!, '😀 Repeat '.length);
    range.setEnd(again.firstChild!, 5);
    act(() => {
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    });
    await user.click(await screen.findByRole('button', { name: 'Add a comment' }));
    const add = within(await screen.findByRole('dialog', { name: 'Add a comment' }));
    await user.type(add.getByLabelText('Comment'), 'Note for revising');
    expect(
      add.getByRole('checkbox', { name: 'Include this comment in local search' }),
    ).not.toBeChecked();
    await user.click(add.getByRole('button', { name: 'Save comment' }));
    const request = calls.find(
      ({ path, method }) => path.endsWith('/comments') && method === 'POST',
    );
    expect(JSON.parse(String(request?.body))).toMatchObject({
      paragraphIndex: 1,
      quote: 'Repeat.\nAgain',
      quoteOffset: 9,
      searchable: false,
    });

    const comment = within(await screen.findByRole('dialog', { name: 'Document comments' }));
    await user.click(await comment.findByRole('button', { name: 'Edit comment' }));
    const field = comment.getByLabelText('Comment');
    await user.clear(field);
    await user.type(field, 'Changed note');
    await user.click(
      comment.getByRole('checkbox', { name: 'Include this comment in local search' }),
    );
    await user.click(comment.getByRole('button', { name: 'Save comment' }));
    expect(await comment.findByText('Changed note')).toBeVisible();
    expect(comment.getByText(/Included in local search/)).toBeVisible();
    await user.click(
      comment.getByRole('checkbox', { name: 'Show comment indicators in the reader' }),
    );
    await user.click(comment.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('button', { name: 'View passage comment' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Comments (1)' }));
    const reopened = within(await screen.findByRole('dialog', { name: 'Document comments' }));
    await user.click(reopened.getByRole('button', { name: 'Delete comment' }));
    const confirmation = within(
      await screen.findByRole('dialog', { name: 'Delete this comment?' }),
    );
    await user.click(confirmation.getByRole('button', { name: 'Delete comment' }));
    expect(await screen.findByText(/No comments yet/)).toBeVisible();
  });

  it('opens and focuses a detached comment from local search without moving playback', async () => {
    mockReaderApi(book, {
      ['GET ' + endpoint + '/comments']: [
        {
          ...defaultComment,
          detached: true,
          segmentIndex: null,
          sectionIndex: 1,
        },
      ],
    });
    const { controller } = await openEditor('?comment=note');
    const dialog = within(await screen.findByRole('dialog', { name: 'Document comments' }));
    const note = await dialog.findByRole('heading', { name: 'Second chapter · Paragraph' });
    await waitFor(() => expect(note).toHaveFocus());
    expect(dialog.getByText(/Detached/)).toBeVisible();
    expect(dialog.queryByRole('button', { name: 'Go to passage' })).toBeNull();
    expect(controller().getState().segmentIndex).toBe(0);
  });

  it('limits comment export to current Word, sends historical version, and previews printable HTML', async () => {
    const { calls } = mockReaderApi(book, {
      ['GET ' + endpoint + '/editor']: firstVersion,
      ['GET ' + endpoint + '/document-export']: () =>
        new Response('<html><p>Formatted text</p></html>'),
    });
    const anchor = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    try {
      const { user, queryClient } = await openEditor();
      const historyKey = [...exportKeys.documentHistory, '', 0];
      queryClient.setQueryData(historyKey, []);
      await user.click(screen.getByRole('button', { name: 'Export document' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Export document' }));
      await user.click(
        await dialog.findByRole('checkbox', { name: 'Include private comments as Word comments' }),
      );
      await user.click(dialog.getByRole('button', { name: 'Download' }));
      expect(await dialog.findByText('Download requested.')).toBeVisible();
      expect(anchor).toHaveBeenCalledTimes(1);
      expect(queryClient.getQueryState(historyKey)?.isInvalidated).toBe(true);
      queryClient.setQueryData(historyKey, []);
      await user.selectOptions(dialog.getByLabelText('Version'), '1');
      expect(dialog.queryByRole('checkbox')).toBeNull();
      await user.selectOptions(dialog.getByLabelText('Format'), 'pdf');
      await user.click(dialog.getByRole('button', { name: 'Preview PDF' }));
      const preview = within(await screen.findByRole('dialog', { name: 'Print preview' }));
      const frame = preview.getByTitle('Printable document');
      expect(frame).toHaveAttribute('srcdoc', '<html><p>Formatted text</p></html>');
      expect(frame).toHaveAttribute('sandbox', 'allow-same-origin allow-modals');
      fireEvent.load(frame);
      expect(preview.getByRole('button', { name: 'Open print options' })).toBeEnabled();
      expect(queryClient.getQueryState(historyKey)?.isInvalidated).toBe(false);
      expect(
        calls
          .filter(({ path }) => path.endsWith('/document-export'))
          .map(({ query }) => Object.fromEntries(query)),
      ).toEqual([
        { format: 'docx', includeComments: 'true' },
        { format: 'html', preview: 'true', version: '1' },
      ]);
    } finally {
      anchor.mockRestore();
    }
  });
});
