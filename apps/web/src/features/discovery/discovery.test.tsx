// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check keyboard-driven global search and direct navigation.
 * Scope: Local requests, categories, fallback help and route mappings.
 * Does NOT belong: SQLite indexing or full browser acceptance.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { json, mockApi, renderWithApp } from '@/test/render';
import { GlobalSearch, SearchTrigger, useGlobalSearch } from './GlobalSearch';
import { featureMatches, searchDestination, type SearchKind } from './searchRoutes';

const inputName = 'Search books, voices, settings and help';

function Shell() {
  const { open, setOpen } = useGlobalSearch();
  return (
    <>
      <SearchTrigger compact onOpen={() => setOpen(true)} />
      {open ? <GlobalSearch onClose={() => setOpen(false)} /> : null}
    </>
  );
}

afterEach(() => vi.unstubAllGlobals());

it('focuses search with either platform shortcut and selects a grouped result by keyboard', async () => {
  const { calls } = mockApi({
    'GET /api/discovery/search': {
      hits: [
        { kind: 'document', id: 'book-id', title: 'Bella’s Story', documentId: null },
        {
          kind: 'voice',
          id: 'kokoro:af_bella',
          title: 'Bella',
          subtitle: 'English (US)',
          documentId: null,
        },
      ],
      partial: true,
    },
  });
  const { router } = renderWithApp(<Shell />);
  const user = userEvent.setup();
  fireEvent.keyDown(document, { ctrlKey: true, shiftKey: true, key: 'k' });
  fireEvent.keyDown(document, { metaKey: true, altKey: true, key: 'k' });
  fireEvent.keyDown(document, { key: 'k' });
  fireEvent.keyDown(document, { ctrlKey: true, key: 'j' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.keyDown(document, { metaKey: true, key: 'K' });
  const input = screen.getByRole('combobox', { name: inputName });
  expect(input).toHaveFocus();
  expect(screen.getByText(/Enter at least two characters/)).toBeVisible();
  await user.keyboard('{Enter}{ArrowUp}');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.keyDown(document, { ctrlKey: true, key: 'k' });
  await user.type(screen.getByRole('combobox', { name: inputName }), ' Bella ');
  expect(screen.getByText(/Searching the local library/)).toBeVisible();
  expect(await screen.findByRole('group', { name: 'Books and documents' })).toBeVisible();
  const voiceGroup = screen.getByRole('group', { name: 'Voices' });
  const voice = within(voiceGroup).getByRole('option', { name: /Bella.*English/ });
  expect(screen.getByRole('status')).toHaveTextContent(/Some matches took too long/);
  expect(screen.getByRole('status')).toHaveClass('order-last');
  expect(calls.find(({ path }) => path === '/api/discovery/search')?.query.get('q')).toBe('Bella');
  await user.keyboard('{ArrowDown}');
  expect(voice).toHaveAttribute('aria-selected', 'true');
  await user.keyboard('{ArrowUp}');
  expect(
    within(screen.getByRole('group', { name: 'Books and documents' })).getByRole('option'),
  ).toHaveAttribute('aria-selected', 'true');
  await user.keyboard('{ArrowDown}');
  expect(voice).toHaveAttribute('aria-selected', 'true');
  await user.keyboard('{Enter}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(router.state.location).toMatchObject({
    pathname: '/voices',
    search: '?voice=kokoro%3Aaf_bella',
  });
});

it('shows offline help and actions if the catalog fails and opens an exact feature', async () => {
  mockApi({
    'GET /api/discovery/search': () =>
      json({ error: { message: 'Offline', code: 'offline' } }, 503),
  });
  const { router } = renderWithApp(<Shell />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Search TTSNative' }));
  await user.type(screen.getByRole('combobox', { name: inputName }), 'dialogue tags');
  expect(await screen.findByText(/The local library is unavailable/)).toBeVisible();
  expect(screen.getByRole('group', { name: 'Help' })).toBeVisible();
  await user.click(
    within(screen.getByRole('group', { name: 'Settings' })).getByRole('option', {
      name: 'Dialogue recognition',
    }),
  );
  expect(router.state.location).toMatchObject({ pathname: '/settings', hash: '#dialogue' });
});

it('shows an empty result and cancels stale requests on close', async () => {
  let signal: AbortSignal | null | undefined;
  mockApi({
    'GET /api/discovery/search': (url: URL, init: RequestInit) => {
      if (url.searchParams.get('q') === 'qzxb') return { hits: [] };
      signal = init.signal;
      return new Promise(() => {});
    },
  });
  const user = userEvent.setup();
  renderWithApp(<Shell />);
  await user.click(screen.getByRole('button', { name: 'Search TTSNative' }));
  const input = screen.getByRole('combobox', { name: inputName });
  await user.type(input, 'qzxb');
  expect(await screen.findByText(/No matches/)).toBeVisible();
  await user.clear(input);
  await user.type(input, 'bqqz');
  await act(() => new Promise((resolve) => setTimeout(resolve, 180)));
  expect(signal?.aborted).toBe(false);
  await user.keyboard('{Escape}');
  expect(signal?.aborted).toBe(true);
});

it.each<[SearchKind, string | null, number | null, string]>([
  ['document', null, null, '/read/item'],
  ['content', 'doc', 11, '/read/doc?sentence=11'],
  ['work', null, null, '/explore?work=item'],
  ['voice', null, null, '/voices?voice=item'],
  ['character', 'doc', 6, '/read/doc?character=Bella+Vale'],
  ['cast', null, null, '/library?cast=item'],
  ['bookmark', 'doc', null, '/read/doc?sentence=0'],
  ['media', null, null, '/settings?media=item#music-effects'],
  ['tag', 'doc', null, '/library?tag=Bella+Vale'],
  ['tag', null, null, '/settings?tag=Bella+Vale#dialogue'],
  ['pronunciation', null, null, '/settings?rule=item#pronunciation'],
])('opens a %s match in its exact view', (kind, documentId, segmentIdx, to) => {
  expect(
    searchDestination({
      kind,
      documentId,
      segmentIdx,
      id: 'item',
      title: 'Bella Vale',
      subtitle: null,
    }).to,
  ).toBe(to);
});

it.each([
  ['import wav', '/settings#music-effects'],
  ['backup checkpoint', '/settings#backup-recovery'],
])('finds the dedicated Settings destination for %s', (phrase, to) => {
  expect(featureMatches(phrase)).toEqual(
    expect.arrayContaining([expect.objectContaining({ group: 'Settings', to })]),
  );
});

it.each(['simple tts', 'quick reading', 'text to speech'])('finds Simple TTS for %s', (phrase) => {
  expect(featureMatches(phrase)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ group: 'Actions', title: 'Simple TTS', to: '/simple-tts' }),
    ]),
  );
});

it('keeps the result count clear when the selected search has successful results', async () => {
  mockApi({
    'GET /api/discovery/search': {
      hits: [{ kind: 'document', id: 'a', title: 'Radial Path', documentId: null }],
      partial: false,
    },
  });
  renderWithApp(<Shell />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Search TTSNative' }));
  const input = screen.getByRole('combobox', { name: inputName });
  await user.type(input, 'Radial Path');
  expect(await screen.findByRole('option', { name: 'Radial Path' })).toBeVisible();
  expect(screen.queryByText(/No matches|Some matches took too long/)).toBeNull();
  expect(screen.getByRole('status')).toHaveClass('sr-only');
  expect(input).toHaveFocus();
});
