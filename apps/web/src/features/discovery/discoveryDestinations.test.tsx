// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify global-search results land on the requested book, sentence, cast or library action.
 * Scope: Deep links and their normal UI interactions, including editing aliases from the selected cast.
 * Does NOT belong: Searching the local index or recognizing dialogue.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { Character } from '@/api/types';
import LibraryPage from '@/features/library/LibraryPage';
import ReaderPage from '@/features/reader/ReaderPage';
import {
  documentDetail,
  json,
  kokoro,
  mockApi,
  mockReaderApi,
  preferences,
  renderWithApp,
  voice,
} from '@/test/render';
import { styles } from '@/test/styledReader';

afterEach(() => vi.unstubAllGlobals());

const book = documentDetail();
const presetId = 'b'.repeat(32);
const ready = voice({ id: 'kokoro:af_bella', name: 'Bella' });
const libraryRoutes = {
  'GET /api/engines': [kokoro()],
  'GET /api/preferences': preferences,
  'GET /api/documents': [],
  'GET /api/voices': [ready],
};

function openLibrary(query: string) {
  return renderWithApp(<LibraryPage />, { path: '/library', route: '/library?' + query });
}

it('shows a selected saved cast, all its names and aliases, and a voice ID until its name loads', async () => {
  let finish: (voices: unknown) => void = () => undefined;
  mockApi({
    ...libraryRoutes,
    'GET /api/voices': () => new Promise((resolve) => (finish = resolve)),
    'GET /api/cast-presets': [
      { id: 'unrelated', name: 'Another court', createdAt: 'now', characters: {} },
      {
        id: presetId,
        name: 'Harbor court',
        createdAt: 'now',
        characters: { Mara: ready.id, Ada: 'custom:archived' },
        aliases: { 'the captain': 'Mara' },
      },
    ],
  });
  const { router } = openLibrary('cast=' + presetId);
  const panel = within(screen.getByRole('region', { name: 'Selected saved cast' }));
  expect(panel.getByRole('status')).toHaveTextContent('Loading the saved cast');
  expect(await panel.findByRole('heading', { name: 'Harbor court' })).toBeVisible();
  expect(panel.getByText('Mara · kokoro:af_bella')).toBeVisible();
  expect(panel.getByText('Ada · custom:archived')).toBeVisible();
  expect(panel.getByText('the captain → Mara')).toBeVisible();
  expect(panel.queryByText('Another court')).not.toBeInTheDocument();
  finish([ready]);
  expect(await panel.findByText('Mara · Bella')).toBeVisible();
  await userEvent.setup().click(panel.getByRole('link', { name: 'Close saved cast' }));
  expect(router.state.location.search).toBe('');
  expect(screen.queryByRole('region', { name: 'Selected saved cast' })).not.toBeInTheDocument();
});

it('handles old saved casts without aliases and explains a missing saved cast', async () => {
  mockApi({
    ...libraryRoutes,
    'GET /api/cast-presets': [
      { id: presetId, name: 'Old court', createdAt: 'now', characters: {} },
    ],
  });
  const { router } = openLibrary('cast=' + presetId);
  expect(await screen.findByRole('heading', { name: 'Old court' })).toBeVisible();
  await act(() => router.navigate('/library?cast=missing'));
  expect(screen.getByText('This saved cast is unavailable.')).toBeVisible();
});

it('opens a character first and saves only that character’s aliases, retaining a refused edit', async () => {
  const ada: Character = { name: 'Ada', voiceId: ready.id, lines: 2, sample: null };
  const mara: Character = {
    name: 'Mara',
    voiceId: null,
    lines: 1,
    sample: null,
    aliases: ['the captain'],
  };
  const endpoint = '/api/documents/' + book.id + '/characters/aliases';
  let refuse = true;
  const { calls } = mockReaderApi(book, {
    ['GET /api/documents/' + book.id + '/characters']: [ada, mara],
    ['GET /api/documents/' + book.id + '/styles']: styles(),
    'GET /api/cast-presets': [],
    ['PUT ' + endpoint]: (_url: URL, init: RequestInit) => {
      if (refuse) {
        refuse = false;
        return json(
          { error: { code: 'alias_in_use', message: 'That alias belongs to Ada.' } },
          409,
        );
      }
      const { aliases } = JSON.parse(String(init.body)) as { aliases: string[] };
      return [ada, { ...mara, aliases }];
    },
  });
  renderWithApp(<ReaderPage />, {
    path: '/read/:documentId',
    route: '/read/' + book.id + '?character=Mara',
  });
  const dialog = within(await screen.findByRole('dialog', { name: 'Voices and effects' }));
  const cast = within(dialog.getByRole('region', { name: 'Characters' }));
  const choices = await cast.findAllByRole('combobox');
  expect(choices.map((input) => input.getAttribute('id'))).toEqual([
    cast.getByLabelText('Mara · 1 lines').id,
    cast.getByLabelText('Ada · 2 lines').id,
  ]);

  const user = userEvent.setup();
  await user.click(cast.getByText('Aliases for Mara'));
  const alternate = cast.getByLabelText('Alternate names for Mara');
  const editor = within(alternate.closest('form')!);
  const save = editor.getByRole('button', { name: 'Save aliases' });
  expect(alternate).toHaveValue('the captain');
  expect(save).toBeDisabled();
  fireEvent.change(alternate, { target: { value: '  the captain \n\n  the navigator  ' } });
  await user.click(save);
  expect(await editor.findByRole('alert')).toHaveTextContent('That alias belongs to Ada.');
  expect(alternate).toHaveValue('  the captain \n\n  the navigator  ');
  fireEvent.change(alternate, { target: { value: '  the captain \n\n  the keeper  ' } });
  await user.click(save);
  await waitFor(() => expect(alternate).toHaveValue('the captain\nthe keeper'));
  expect(save).toBeDisabled();
  expect(
    calls.filter(({ path }) => path === endpoint).map(({ body }) => JSON.parse(String(body))),
  ).toEqual([
    { name: 'Mara', aliases: ['the captain', 'the navigator'] },
    { name: 'Mara', aliases: ['the captain', 'the keeper'] },
  ]);
});

it.each([
  ['3', 'Sentence 4.', 'Chapter Two'],
  ['5000', 'Chapter One', 'Chapter One'],
  ['-1', 'Chapter One', 'Chapter One'],
])(
  'opens sentence link %s in the right section without playing it',
  async (index, text, chapter) => {
    mockReaderApi(book);
    const { media } = renderWithApp(<ReaderPage />, {
      path: '/read/:documentId',
      route: '/read/' + book.id + '?sentence=' + index,
    });
    const segment = await screen.findByText(text, { selector: '.reader-seg' });
    expect(await screen.findByText(new RegExp('Section .* ' + chapter))).toBeVisible();
    await waitFor(() => expect(segment).toHaveAttribute('aria-current', 'true'));
    expect(media.play).not.toHaveBeenCalled();
  },
);

it('filters the library to the exact selected tag and clears that filter', async () => {
  mockApi({
    ...libraryRoutes,
    'GET /api/documents': [
      documentDetail({ shelf: { ...book.shelf, tags: ['Night shift'] } }),
      documentDetail({
        id: 'c'.repeat(32),
        title: 'Day watch',
        progress: {
          segmentIndex: 1,
          percent: 25,
          updatedAt: '2026-10-19T14:00:00Z',
          voiceId: null,
        },
      }),
    ],
  });
  const { router } = openLibrary('tag=Night+shift');
  expect(await screen.findByText('Tagged Night shift')).toBeVisible();
  expect(screen.getByText('The Lighthouse')).toBeVisible();
  expect(screen.queryByText('Day watch')).not.toBeInTheDocument();
  expect(screen.queryByText('Continue listening')).not.toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('link', { name: 'Clear tag' }));
  expect(await screen.findByText('Continue listening')).toBeVisible();
  expect(screen.getAllByText('Day watch')).toHaveLength(2);
  expect(router.state.location.search).toBe('');
});

it.each([
  ['paste', 'Paste text'],
  ['web', 'Import a web page'],
  ['pdf', 'Review a scanned PDF'],
])('opens library add action %s and clears just that query on close', async (entry, title) => {
  mockApi(libraryRoutes);
  const { router } = openLibrary('add=' + entry + '&tag=Night+shift');
  const dialog = within(await screen.findByRole('dialog', { name: title }));
  await userEvent.setup().click(dialog.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(router.state.location.search).toBe('?tag=Night+shift');
});

it('pauses the reader before a cast preview while settings are still loading', async () => {
  mockReaderApi(book, {
    'GET /api/preferences': () => new Promise(() => {}),
    ['GET /api/documents/' + book.id + '/characters']: [],
    ['GET /api/documents/' + book.id + '/cast/review']: {
      total: 1,
      pageSize: 20,
      lines: [
        {
          index: 3,
          text: 'Alda says, “Wait.”',
          speaker: 'Alda',
          source: 'detected',
          suggestedSpeaker: null,
          sectionIndex: 1,
        },
      ],
    },
  });
  const { media } = renderWithApp(<ReaderPage />, {
    path: '/read/:documentId',
    route: '/read/' + book.id,
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Voices & effects' }));
  await user.click(screen.getByRole('button', { name: 'Review dialogue' }));
  media.pause.mockClear();
  await user.click(await screen.findByRole('button', { name: 'Preview sentence 4' }));
  await waitFor(() => expect(media.pause).toHaveBeenCalled());
});
