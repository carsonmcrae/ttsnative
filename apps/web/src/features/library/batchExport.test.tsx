// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The library's batch export flow through the existing export endpoint.
 * Scope: Selection, common MP3/M4B settings, pending submission, partial failure and retry,
 *   unconfirmed requests, the ten-document limit and recovery when reading settings fail to load.
 * Does NOT belong: Running the jobs or testing the Exports page (features/exports).
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { documentDetail, json, mockApi, preferences, renderWithApp, voice } from '@/test/render';
import { BatchExportDialog } from './BatchExportDialog';
import { LibraryList } from './LibraryList';
import { ALL } from './views';

afterEach(() => vi.unstubAllGlobals());

const documents = [
  documentDetail({ id: 'a'.repeat(32), title: 'First book' }),
  documentDetail({ id: 'b'.repeat(32), title: 'Second book' }),
];
const settings = { ...preferences, defaultVoiceId: 'kokoro:bm_george', pace: 1.1 };

const dialog = () => screen.getByRole('dialog', { name: 'Export selected documents' });

it('offers a report and a retry when the server refuses an export due to storage failure', async () => {
  mockApi({
    'GET /api/preferences': settings,
    'POST /api/exports': json({ error: { code: 'disk_full', message: 'Storage is full.' } }, 507),
  });
  renderWithApp(<BatchExportDialog documents={documents.slice(0, 1)} onClose={vi.fn()} />);
  const modal = within(dialog());
  const queue = modal.getByRole('button', { name: 'Queue exports' });
  await waitFor(() => expect(queue).toBeEnabled());
  await userEvent.click(queue);
  expect(await modal.findByText('Storage is full.')).toBeVisible();
  expect(modal.getByRole('link', { name: 'Report on GitHub' })).toHaveAttribute(
    'href',
    expect.stringContaining('/issues/new'),
  );
  expect(modal.getByRole('button', { name: 'Retry unqueued' })).toBeEnabled();
});
const jobs = (calls: ReturnType<typeof mockApi>['calls']) =>
  calls.filter((call) => call.method === 'POST' && call.path === '/api/exports');

function exportButton(dialog: HTMLElement, name = 'Queue exports') {
  return within(dialog).getByRole('button', { name });
}

it('queues separate jobs and retries only refused documents', async () => {
  let release = (_response: Response) => {};
  const hold = new Promise<Response>((resolve) => {
    release = resolve;
  });
  let attempt = 0;
  const { calls } = mockApi({
    'GET /api/preferences': settings,
    'POST /api/exports': () => {
      attempt += 1;
      if (attempt === 1) return hold;
      return attempt === 2
        ? json({ error: { code: 'export_queue_full', message: 'The export queue is full.' } }, 429)
        : json({ id: 'second-job' }, 202);
    },
  });
  const { router } = renderWithApp(
    <LibraryList documents={documents} view={ALL} folders={[]} collections={[]} total={2} />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Select' }));
  const exportAudio = screen.getByRole('button', { name: 'Export audio…' });
  expect(exportAudio).toBeDisabled();
  for (const document of documents) {
    await user.click(screen.getByRole('checkbox', { name: `Select ${document.title}` }));
  }
  await user.click(exportAudio);
  const modal = dialog();
  const format = within(modal).getByRole('combobox', { name: 'Format' });
  expect(within(format).getAllByRole('option')).toHaveLength(2);
  await user.selectOptions(format, 'm4b');
  const queue = exportButton(modal);
  await waitFor(() => expect(queue).toBeEnabled());
  act(() => {
    fireEvent.click(queue);
    fireEvent.click(queue);
  });
  await waitFor(() => expect(jobs(calls)).toHaveLength(1));
  expect(queue).toBeDisabled();
  expect(format).toBeDisabled();
  await user.click(within(modal).getAllByRole('button', { name: 'Close' })[0] as HTMLElement);
  expect(dialog()).toBeInTheDocument();
  release(json({ id: 'first-job' }, 202));
  expect(await within(modal).findByText('The export queue is full.')).toBeVisible();
  expect(within(modal).getByRole('status', { name: 'Batch export progress' })).toHaveTextContent(
    '1 of 2 added to Exports',
  );
  await user.click(exportButton(modal, 'Retry unqueued'));
  await waitFor(() => expect(within(modal).getByText('2 of 2 added to Exports.')).toBeVisible());
  expect(jobs(calls).map((call) => JSON.parse(String(call.body)))).toEqual(
    [documents[0], documents[1], documents[1]].map((document) => ({
      documentId: document?.id,
      voiceId: settings.defaultVoiceId,
      pace: settings.pace,
      format: 'm4b',
      layout: 'single',
      captions: false,
      useCover: true,
    })),
  );
  expect(exportButton(modal)).toBeDisabled();
  await user.click(within(modal).getByRole('link', { name: 'View Exports' }));
  expect(router.state.location.pathname).toBe('/exports');
});

it('queues independent chapter, format, voice and pace choices and respects a saved voice', async () => {
  const readerVoice = voice({ id: 'kokoro:af_bella', name: 'Bella' });
  const { calls } = mockApi({
    'GET /api/preferences': settings,
    'GET /api/voices': [voice(), readerVoice, voice({ id: 'piper:unavailable', available: false })],
    'POST /api/exports': json({ id: 'job' }, 202),
  });
  const books = [
    documentDetail({ ...documents[0], sectionCount: 3 }),
    documentDetail({
      ...documents[1],
      sectionCount: 1,
      progress: { segmentIndex: 0, percent: 0, voiceId: readerVoice.id, updatedAt: '' },
    }),
  ];
  renderWithApp(<BatchExportDialog documents={books} onClose={vi.fn()} />);
  const modal = dialog();
  const user = userEvent.setup();
  const book = within(modal).getAllByRole('listitem')[0]!;
  await user.click(within(book).getByText('Options for First book'));
  const controls = within(book);
  const voiceField = controls.getByLabelText('Narration voice');
  expect(await controls.findByRole('option', { name: /Bella/ })).toBeInTheDocument();
  expect(
    controls.getAllByRole('option').map((option) => option.getAttribute('value')),
  ).not.toContain('piper:unavailable');
  await user.selectOptions(voiceField, readerVoice.id);
  await user.selectOptions(voiceField, '');
  await user.selectOptions(voiceField, 'kokoro:af_heart');
  await user.selectOptions(controls.getByLabelText('Output format'), 'm4b');
  await user.selectOptions(controls.getByLabelText('Output format'), '');
  await user.selectOptions(controls.getByLabelText('Output format'), 'm4b');
  const pace = controls.getByLabelText('Speaking pace');
  const queue = exportButton(modal);
  for (const value of ['0.3', '2.2']) {
    fireEvent.change(pace, { target: { value } });
    expect(queue).toBeDisabled();
    expect(within(modal).getByText(/Choose a speaking pace/)).toBeVisible();
  }
  fireEvent.change(pace, { target: { value: '' } });
  expect(queue).toBeEnabled();
  fireEvent.change(pace, { target: { value: '1.25' } });
  fireEvent.change(controls.getByLabelText('First section'), { target: { value: '2' } });
  fireEvent.change(controls.getByLabelText('Last section'), { target: { value: '2' } });
  await user.click(queue);
  await waitFor(() => expect(jobs(calls)).toHaveLength(2));
  const [first, second] = jobs(calls).map((call) => JSON.parse(String(call.body)));
  expect(first).toMatchObject({
    voiceId: 'kokoro:af_heart',
    pace: 1.25,
    format: 'm4b',
    firstSection: 1,
    lastSection: 1,
  });
  expect(second).toMatchObject({ voiceId: readerVoice.id, pace: settings.pace, format: 'mp3' });
  expect(second).not.toHaveProperty('firstSection');
});

it('does not retry a submission that the connection could not confirm', async () => {
  const { calls } = mockApi({
    'GET /api/preferences': settings,
    'POST /api/exports': () => {
      throw new TypeError('Connection was lost');
    },
  });
  const close = vi.fn();
  renderWithApp(<BatchExportDialog documents={documents.slice(0, 1)} onClose={close} />);
  const user = userEvent.setup();
  const modal = dialog();
  expect(within(modal).getByRole('combobox', { name: 'Format' })).toHaveValue('mp3');
  const queue = exportButton(modal);
  await waitFor(() => expect(queue).toBeEnabled());
  await user.click(queue);
  expect(
    await within(modal).findByText('Could not confirm. Check Exports before trying again.'),
  ).toBeVisible();
  expect(queue).toBeDisabled();
  const report = within(modal).getByRole<HTMLAnchorElement>('link', { name: 'Report on GitHub' });
  expect(new URL(report.href).searchParams.get('diagnostics')).toContain('network_error');
  expect(within(modal).getByRole('link', { name: 'View Exports' })).toBeVisible();
  expect(jobs(calls)).toHaveLength(1);
  await user.click(within(modal).getAllByRole('button', { name: 'Close' })[1] as HTMLElement);
  expect(close).toHaveBeenCalledOnce();
});

it('enforces the batch size and can be closed without submitting anything', async () => {
  const { calls } = mockApi({ 'GET /api/preferences': settings });
  const close = vi.fn();
  const largeBatch = Array.from({ length: 11 }, (_, i) => ({ id: String(i), title: `Book ${i}` }));
  renderWithApp(<BatchExportDialog documents={largeBatch} onClose={close} />);
  const modal = dialog();
  expect(within(modal).getByText('Select up to 10 documents per batch.')).toBeVisible();
  expect(exportButton(modal)).toBeDisabled();
  await userEvent.setup().keyboard('{Escape}');
  expect(close).toHaveBeenCalledOnce();
  expect(jobs(calls)).toHaveLength(0);
});

it('waits for reading settings and lets the user retry loading them', async () => {
  let requests = 0;
  mockApi({
    'GET /api/preferences': () => {
      requests += 1;
      return requests === 1
        ? json({ error: { code: 'not_found', message: 'Settings unavailable.' } }, 404)
        : settings;
    },
  });
  renderWithApp(<BatchExportDialog documents={documents} onClose={vi.fn()} />);
  const modal = dialog();
  const user = userEvent.setup();
  expect(exportButton(modal)).toBeDisabled();
  expect(await within(modal).findByRole('alert')).toHaveTextContent('Settings unavailable.');
  await user.click(within(modal).getByRole('button', { name: 'Retry settings' }));
  await waitFor(() => expect(exportButton(modal)).toBeEnabled());
});
