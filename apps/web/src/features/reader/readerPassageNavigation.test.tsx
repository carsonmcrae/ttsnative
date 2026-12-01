// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the reader's passage links while text and annotations are loading.
 * Scope: A shared comment location, destination scrolling, private links, and page metadata.
 * Does NOT belong: Editing comments or audio synthesis.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { documentDetail, mockReaderApi, renderWithApp, sectionText } from '@/test/render';
import { DocumentText } from './DocumentText';
import ReaderPage from './ReaderPage';

const doc = documentDetail();
const comments = ['east', 'west'].map((id) => ({
  id,
  body: 'Observation ' + id,
  searchable: true,
  createdAt: '2026-11-18T10:00:00Z',
  updatedAt: null,
  quote: '',
  paragraphIndex: 1,
  detached: false,
  sectionIndex: 0,
  segmentIndex: 1,
}));
const commentsKey = 'GET /api/documents/' + doc.id + '/comments';

it('opens multiple notes from one indicator and jumps to their common passage', async () => {
  mockReaderApi(doc, { [commentsKey]: comments });
  const { container } = renderWithApp(<ReaderPage />, {
    path: '/read/:documentId',
    route: '/read/' + doc.id,
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'View 2 passage comments' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Document comments' }));
  expect(await dialog.findByText('Observation east')).toBeVisible();
  expect(dialog.getByText('Observation west')).toBeVisible();
  const first = dialog.getByText('Observation east').closest('li')!;
  expect(within(first).getByRole('heading')).toHaveFocus();
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
  await user.click(within(first).getByRole('button', { name: 'Go to passage' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  const target = container.querySelector('[data-index="1"]');
  await waitFor(() => expect(target).toHaveAttribute('data-active', 'true'));
  expect(scroll.mock.contexts).toContain(target);
});

it('removes only the deep-linked comment parameter when navigating to a different section', async () => {
  mockReaderApi(doc, { [commentsKey]: [{ ...comments[0], sectionIndex: 1, segmentIndex: 3 }] });
  const { router, container } = renderWithApp(<ReaderPage />, {
    path: '/read/:documentId',
    route: '/read/' + doc.id + '?comment=east&source=library',
  });
  const dialog = within(await screen.findByRole('dialog', { name: 'Document comments' }));
  await userEvent.setup().click(await dialog.findByRole('button', { name: 'Go to passage' }));
  await waitFor(() => expect(router.state.location.search).toBe('?source=library'));
  await waitFor(() =>
    expect(container.querySelector('[data-index="3"]')).toHaveAttribute('data-active', 'true'),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('waits for a destination that is missing from the current text without moving focus', () => {
  mockReaderApi(doc);
  const segments = sectionText(doc, 0).segments;
  const { container } = renderWithApp(
    <DocumentText
      segments={segments}
      bookmarked={new Set()}
      activeIndex={null}
      autoScroll={false}
      onSelect={vi.fn()}
      navigationTarget={{ index: 3 }}
    />,
  );
  expect(container.querySelector('[data-destination]')).toBeNull();
  expect(document.body).toHaveFocus();
});

it('omits the original page when a one-page PDF supplies no section page number', async () => {
  const single = documentDetail({
    ...doc,
    pageCount: 1,
    sectionCount: 1,
    segmentCount: 2,
    sections: [{ ...doc.sections[0]!, page: null }],
  });
  mockReaderApi(single, {
    ['GET /api/documents/' + doc.id + '/sections/0/characters']: [
      { name: 'Alex', voiceId: null, indexes: [1] },
    ],
  });
  renderWithApp(<ReaderPage />, { path: '/read/:documentId', route: '/read/' + doc.id });
  const user = userEvent.setup();
  await user.click(await screen.findByText('Reading settings', { exact: true }));
  await user.click(await screen.findByRole('button', { name: /Alex · 1 line/ }));
  const lines = within(screen.getByRole('list', { name: 'Alex dialogue' }));
  expect(lines.getByRole('button', { name: /Sentence 2/ })).toBeVisible();
  expect(lines.queryByText(/Original page/)).toBeNull();
});
