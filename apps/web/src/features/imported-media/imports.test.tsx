// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Test imported audio management.
 * Scope: Exercise Settings controls and query invalidation with synthetic responses.
 * Does NOT belong: Decoding audio or testing physical playback devices.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { documentDetail, json, mockApi, preferences, renderWithApp } from '@/test/render';
import type { Assignment, ImportedMedia } from './queries';
import { ImportedMediaPanel } from './ImportedMediaPanel';

const item: ImportedMedia = {
  id: '1'.repeat(32),
  name: 'Shelf bell',
  kind: 'effect',
  revision: 'a'.repeat(64),
  volume: 75,
  fadeMs: 0,
  loop: false,
  tags: [],
  available: true,
  durationSeconds: 1,
  sizeBytes: 16044,
};
const doc = documentDetail();

it('reports storage query and assignment errors, preserves file picker cancellation, and names an untitled import', async () => {
  const user = userEvent.setup();
  let complete!: (response: Response) => void;
  const upload = new Promise<Response>((resolve) => {
    complete = resolve;
  });
  const melody = { ...item, kind: 'music' as const, name: 'Imported audio' };
  const prior = { ...melody, id: '3'.repeat(32), name: 'Previous' };
  const library = vi
    .fn()
    .mockReturnValueOnce(json({ error: { code: 'busy', message: 'Library is busy.' } }, 503))
    .mockReturnValue([melody]);
  const arrangement = `/api/documents/${doc.id}/media`;
  const { calls } = mockApi({
    'GET /api/preferences': preferences,
    'GET /api/media': library,
    'POST /api/media': () => upload,
    'GET /api/documents': [doc],
    [`GET /api/documents/${doc.id}`]: doc,
    [`GET ${arrangement}`]: [{ sectionIndex: null, media: prior }],
    [`PUT ${arrangement}`]: () =>
      json({ error: { code: 'busy', message: 'Please retry the assignment.' } }, 409),
  });
  renderWithApp(<ImportedMediaPanel />, {
    path: '/settings',
    route: `/settings?document=${doc.id}#music-effects`,
  });
  await screen.findByText('Library is busy.');
  const picker = screen.getByLabelText('Import WAV file');
  fireEvent.change(picker, { target: { files: [] } });
  const imports = () =>
    calls.filter(({ method, path }) => method === 'POST' && path === '/api/media');
  expect(imports()).toHaveLength(0);
  await user.upload(picker, new File(['pcm'], '.wav', { type: 'audio/wav' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Importing audio');
  expect(imports()[0]?.query.get('name')).toBe('Imported audio');
  await act(async () => complete(json(melody)));
  await screen.findByLabelText('Preview Imported audio');
  fireEvent.change(screen.getByLabelText('Replace audio file'), { target: { files: [] } });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await user.click(await screen.findByRole('button', { name: 'Replace assignment' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Please retry the assignment.');
});

it('imports a cue, edits its metadata, assigns it to a section, replaces its file and confirms removal', async () => {
  const user = userEvent.setup();
  let items: ImportedMedia[] = [];
  let rows: Assignment[] = [];
  let removalBlocked = true;
  const arrangement = `/api/documents/${doc.id}/media`;
  const { calls } = mockApi({
    'GET /api/preferences': preferences,
    'GET /api/media': () => items,
    'POST /api/media': () => {
      items = [item];
      return item;
    },
    [`PATCH /api/media/${item.id}`]: (_url: URL, init: RequestInit) => {
      const updated = { ...item, ...JSON.parse(String(init.body)) } as ImportedMedia;
      items = [updated];
      return updated;
    },
    [`PUT /api/media/${item.id}/audio`]: () => {
      items = [{ ...items[0]!, revision: 'b'.repeat(64) }];
      return items[0];
    },
    [`DELETE /api/media/${item.id}`]: () => {
      if (removalBlocked)
        return json({ error: { code: 'busy', message: 'The audio could not be removed.' } }, 409);
      items = [];
      return new Response(null, { status: 204 });
    },
    'GET /api/documents': [doc],
    [`GET /api/documents/${doc.id}`]: doc,
    [`GET ${arrangement}`]: () => rows,
    [`PUT ${arrangement}`]: (_url: URL, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as {
        mediaId: string | null;
        sectionIndex: number | null;
      };
      rows = body.mediaId ? [{ media: items[0]!, sectionIndex: body.sectionIndex }] : [];
      return rows;
    },
  });
  renderWithApp(<ImportedMediaPanel />);
  const file = new File(['PCM fixture'], 'Shelf bell.wav', { type: 'audio/wav' });
  await user.selectOptions(screen.getByLabelText('Import as'), 'effect');
  await user.upload(screen.getByLabelText('Import WAV file'), file);
  await screen.findByLabelText('Preview Shelf bell');
  expect(calls.find((c) => c.method === 'POST')?.query.toString()).toBe(
    'kind=effect&name=Shelf+bell',
  );
  await user.clear(screen.getByLabelText('Name'));
  await user.type(screen.getByLabelText('Name'), 'Library bell');
  await user.type(screen.getByLabelText('Tags (comma-separated)'), 'chapter, library');
  fireEvent.change(screen.getByLabelText('Default volume (%)'), { target: { value: 55 } });
  fireEvent.change(screen.getByLabelText('Fade-in (milliseconds)'), { target: { value: 200 } });
  await user.click(screen.getByRole('checkbox', { name: 'Loop during narration' }));
  await user.click(screen.getByRole('button', { name: 'Save audio settings' }));
  await screen.findByLabelText('Preview Library bell');
  expect(items[0]).toMatchObject({
    volume: 55,
    fadeMs: 200,
    loop: true,
    tags: ['chapter', 'library'],
  });
  await user.selectOptions(screen.getByLabelText('Document'), doc.id);
  await user.selectOptions(
    screen.getByLabelText('Apply to'),
    await screen.findByRole('option', { name: doc.sections[1]!.title }),
  );
  await user.click(screen.getByRole('button', { name: 'Assign here' }));
  await screen.findByText('Assigned here: Library bell');
  expect(rows[0]?.sectionIndex).toBe(1);
  await user.click(screen.getByRole('button', { name: 'Clear assignment' }));
  await screen.findByText('No assignment at this scope.');
  await user.upload(screen.getByLabelText('Replace audio file'), file);
  const replace = await screen.findByRole('dialog', { name: 'Replace the managed audio?' });
  await user.click(within(replace).getByRole('button', { name: 'Replace audio' }));
  await waitFor(() =>
    expect(screen.getByLabelText('Preview Library bell')).toHaveAttribute(
      'src',
      expect.stringContaining('v=' + 'b'.repeat(64)),
    ),
  );
  await user.click(screen.getByRole('button', { name: 'Remove imported item' }));
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
  );
  expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: 'Remove imported item' }));
  const confirmRemoval = async () =>
    user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove item' }),
    );
  await confirmRemoval();
  expect(await screen.findByRole('alert')).toHaveTextContent('The audio could not be removed.');
  expect(screen.getByLabelText('Managed audio')).toBeInTheDocument();
  removalBlocked = false;
  await user.click(screen.getByRole('button', { name: 'Remove imported item' }));
  await confirmRemoval();
  await waitFor(() => expect(screen.queryByLabelText('Managed audio')).not.toBeInTheDocument());
});

it('opens a missing item from global search and explains repair, invalid replacement and upload errors', async () => {
  const user = userEvent.setup();
  const missing = { ...item, available: false };
  const error = () =>
    json({ error: { code: 'unsupported_audio', message: 'Use 16-bit PCM WAV.' } }, 400);
  mockApi({
    'GET /api/preferences': preferences,
    'GET /api/media': [missing],
    'GET /api/documents': [],
    'PUT /api/media': error,
    'POST /api/media': error,
  });
  renderWithApp(<ImportedMediaPanel />, {
    path: '/settings',
    route: `/settings?media=${item.id}#music-effects`,
  });
  expect(await screen.findByText(/managed copy is missing/)).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Managed audio'), '');
  expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Managed audio'), item.id);
  const invalid = new File(['bad'], 'Invalid.wav', { type: 'audio/wav' });
  await user.upload(screen.getByLabelText('Replace audio file'), invalid);
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Replace audio' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('Use 16-bit PCM WAV.');
  await user.upload(screen.getByLabelText('Import WAV file'), invalid);
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
});
