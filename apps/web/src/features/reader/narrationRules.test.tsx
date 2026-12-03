// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the rule editor through its accessible controls.
 * Scope: Rule independence, validation, server updates, preview and reader integration.
 * Does NOT belong: Audio quality, rule persistence internals or engine capabilities.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import type { NarrationRule, NarrationRulesUpdate } from '@/api/types';
import {
  documentDetail,
  kokoro,
  mockApi,
  mockReaderApi,
  preferences,
  readerRoutes,
  renderWithApp,
  voice,
} from '@/test/render';
import { NarrationRules } from './NarrationRules';
import ReaderPage from './ReaderPage';

afterEach(() => vi.unstubAllGlobals());

const book = documentDetail();
const path = `/api/documents/${book.id}/narration-rules`;
const voiceId = 'kokoro:af_heart';
const bold: NarrationRule = { trigger: 'bold', enabled: true, value: 0.85 };
const italic: NarrationRule = { trigger: 'italic', enabled: false, value: 1.15 };
const paragraph: NarrationRule = { trigger: 'paragraph', enabled: true, value: 400 };

function fixture(initial: NarrationRule[] = [], extras: Record<string, unknown> = {}) {
  let rules = initial;
  let revision = 0;
  const updates: NarrationRulesUpdate[] = [];
  const { calls } = mockApi({
    'GET /api/engines': [
      kokoro({
        controls: [
          { name: 'pace', label: 'Pace', default: 1, minimum: 0.5, maximum: 2, step: 0.05 },
        ],
      }),
    ],
    'GET /api/preferences': preferences,
    'GET /api/voices': [voice()],
    [`GET ${path}`]: () => ({ rules, revision: String(revision) }),
    [`PUT ${path}`]: (_url: URL, init: RequestInit) => {
      const update = JSON.parse(String(init.body)) as NarrationRulesUpdate;
      updates.push(update);
      rules = update.rules;
      revision += 1;
      return { rules, revision: String(revision) };
    },
    ...extras,
  });
  const user = userEvent.setup();
  const onChanged = vi.fn();
  const onPreview = vi.fn();
  const { queryClient } = renderWithApp(
    <NarrationRules
      documentId={book.id}
      voiceId={voiceId}
      pace={1.1}
      onChanged={onChanged}
      onPreview={onPreview}
    />,
  );
  return { user, onChanged, onPreview, calls, updates, queryClient };
}

const button = (name: string) => screen.getByRole('button', { name });

it('creates, edits, enables, disables and deletes rules independently', async () => {
  const { user, updates, onChanged } = fixture();
  expect(await screen.findByText(/Ordinary narration is on/)).toBeVisible();
  await user.click(button('Add rule'));
  const add = within(screen.getByRole('dialog', { name: 'Add narration rule' }));
  expect(add.getByRole('combobox', { name: 'Trigger' })).toHaveValue('bold');
  await user.click(add.getByRole('button', { name: 'Save rule' }));
  expect(await screen.findByText('0.85× pace · Active')).toBeVisible();

  await user.click(button('Add rule'));
  const second = within(screen.getByRole('dialog', { name: 'Add narration rule' }));
  expect(second.getByRole('option', { name: 'Bold text' })).toBeDisabled();
  await user.selectOptions(second.getByRole('combobox', { name: 'Trigger' }), 'paragraph');
  expect(second.queryByRole('combobox', { name: 'Emphasis' })).not.toBeInTheDocument();
  const pause = second.getByRole('spinbutton', { name: 'Extra pause (seconds)' });
  await user.clear(pause);
  await user.type(pause, '11');
  expect(second.getByRole('button', { name: 'Save rule' })).toBeDisabled();
  await user.clear(pause);
  await user.type(pause, '0');
  await user.click(second.getByRole('button', { name: 'Save rule' }));
  expect(await screen.findByText('0 s extra pause · Active')).toBeVisible();

  await user.click(button('Disable Bold text rule'));
  expect(await screen.findByText('0.85× pace · Disabled')).toBeVisible();
  expect(screen.getByText('0 s extra pause · Active')).toBeVisible();
  await user.click(button('Enable Bold text rule'));
  expect(await screen.findByText('0.85× pace · Active')).toBeVisible();

  await user.click(button('Edit Paragraph boundary rule'));
  const edit = within(screen.getByRole('dialog', { name: 'Edit narration rule' }));
  await user.clear(edit.getByRole('spinbutton', { name: 'Extra pause (seconds)' }));
  await user.type(edit.getByRole('spinbutton', { name: 'Extra pause (seconds)' }), '0.4');
  await user.click(edit.getByRole('button', { name: 'Save rule' }));
  expect(await screen.findByText('0.4 s extra pause · Active')).toBeVisible();

  await user.click(button('Delete Bold text rule'));
  await waitFor(() => expect(screen.queryByText('Bold text')).not.toBeInTheDocument());
  expect(updates.at(-1)).toEqual({ rules: [paragraph], expectedRevision: '5' });
  expect(onChanged).toHaveBeenCalledTimes(6);
});

it('can restore ordinary narration without affecting another book', async () => {
  const { user, calls, updates } = fixture([bold, italic, paragraph]);
  expect(await screen.findByText('1.15× pace · Disabled')).toBeVisible();
  await user.click(button('Reset to defaults'));
  const reset = within(screen.getByRole('dialog', { name: 'Reset narration rules?' }));
  await user.click(reset.getByRole('button', { name: 'Cancel' }));
  expect(updates).toHaveLength(0);
  await user.click(button('Reset to defaults'));
  await user.click(button('Reset rules'));
  expect(await screen.findByText(/Ordinary narration is on/)).toBeVisible();
  expect(updates).toEqual([{ rules: [], expectedRevision: '0' }]);
  expect(calls.filter((call) => call.method === 'PUT').map((call) => call.path)).toEqual([path]);
});

it('compares an inactive rule against ordinary narration in the selected voice', async () => {
  const { user, calls, onPreview, updates } = fixture([italic], {
    [`POST ${path}/preview`]: (_url: URL, init: RequestInit) => {
      const { original } = JSON.parse(String(init.body)) as { original: boolean };
      return new Response(new Blob(['wav']), {
        headers: { 'X-Audio-Url': original ? '/api/audio/ordinary' : '/api/audio/with-rule' },
      });
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Preview Italic text rule' }));
  await user.click(button('Preview ordinary'));
  expect(await screen.findByRole('button', { name: 'Stop preview' })).toBeVisible();
  await user.click(button('Preview rule'));
  await waitFor(() => expect(onPreview).toHaveBeenCalledTimes(2));
  const sent = calls
    .filter((call) => call.method === 'POST')
    .map((call) => JSON.parse(String(call.body)) as unknown);
  expect(sent).toEqual([
    { rule: italic, voiceId, pace: 1.1, original: true },
    { rule: italic, voiceId, pace: 1.1, original: false },
  ]);
  expect(updates).toHaveLength(0);
});

it('previews, saves and clears emphasis independently from speaking pace', async () => {
  const { user, calls, updates } = fixture([bold, italic], {
    [`POST ${path}/preview`]: (_url: URL, init: RequestInit) => {
      const { rule } = JSON.parse(String(init.body)) as { rule: NarrationRule };
      return new Response(new Blob(['wav']), {
        headers: { 'X-Audio-Url': `/api/audio/${rule.emphasis}` },
      });
    },
  });
  const editor = async () => {
    await user.click(await screen.findByRole('button', { name: 'Edit Bold text rule' }));
    return screen.getByRole('combobox', { name: 'Emphasis' });
  };
  const emphasis = await editor();
  expect(emphasis).toHaveValue('');
  await user.selectOptions(emphasis, 'subtle');
  await user.click(button('Preview rule'));
  expect(await screen.findByRole('button', { name: 'Stop preview' })).toBeVisible();
  await user.selectOptions(emphasis, 'moderate');
  await user.click(button('Preview rule'));
  expect(await screen.findByRole('button', { name: 'Stop preview' })).toBeVisible();
  expect(
    calls
      .filter((call) => call.method === 'POST')
      .map((call) => JSON.parse(String(call.body)) as unknown),
  ).toEqual([
    { rule: { ...bold, emphasis: 'subtle' }, voiceId, pace: 1.1, original: false },
    { rule: { ...bold, emphasis: 'moderate' }, voiceId, pace: 1.1, original: false },
  ]);
  await user.click(button('Save rule'));
  expect(await screen.findByText('0.85× pace · Moderate emphasis · Active')).toBeVisible();
  expect(updates.at(-1)?.rules).toEqual([italic, { ...bold, emphasis: 'moderate' }]);
  const saved = await editor();
  expect(saved).toHaveValue('moderate');
  await user.selectOptions(saved, '');
  await user.click(button('Save rule'));
  expect(await screen.findByText('0.85× pace · Active')).toBeVisible();
  expect(updates.at(-1)?.rules).toEqual([italic, { ...bold, emphasis: null }]);
});

it('keeps pace preview available when the chosen voice cannot emphasize words', async () => {
  const { user } = fixture([{ ...bold, emphasis: 'subtle' }], {
    'GET /api/voices': [voice({ languageCode: 'ja' })],
  });
  await user.click(await screen.findByRole('button', { name: 'Preview Bold text rule' }));
  expect(
    await screen.findByText(/Choose an English Kokoro voice to preview emphasis/),
  ).toBeVisible();
  expect(button('Preview rule')).toBeEnabled();
});

it('keeps a draft on its original revision even when book rules refetch behind the dialog', async () => {
  let revision = 'original';
  const edits: NarrationRulesUpdate[] = [];
  let updated: NarrationRule[] = [bold];
  const { user, queryClient } = fixture(undefined, {
    [`GET ${path}`]: () => ({ rules: updated, revision }),
    [`PUT ${path}`]: (_url: URL, init: RequestInit) => {
      const edit = JSON.parse(String(init.body)) as NarrationRulesUpdate;
      edits.push(edit);
      if (edit.expectedRevision !== revision) {
        return new Response(
          JSON.stringify({ error: { code: 'narration_rules_changed', message: 'Rules changed.' } }),
          {
            status: 409,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }
      updated = edit.rules;
      return { rules: updated, revision: 'saved' };
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Edit Bold text rule' }));
  const amount = screen.getByRole('spinbutton', { name: 'Speaking pace (×)' });
  await user.clear(amount);
  await user.type(amount, '0.75');
  revision = 'concurrent';
  updated = [bold, italic];
  await act(() => queryClient.invalidateQueries({ queryKey: ['documents', book.id] }));
  await user.click(button('Save rule'));
  expect(await screen.findByText('Rules changed.')).toBeVisible();
  expect(amount).toHaveValue(0.75);
  await user.click(button('Save rule'));
  expect(await screen.findByText('0.75× pace · Active')).toBeVisible();
  expect(edits.at(-1)).toEqual({
    rules: [italic, { ...bold, value: 0.75 }],
    expectedRevision: 'concurrent',
  });
});

it('explains when the reading voice cannot preview a pace change', async () => {
  const { user, calls } = fixture([italic], { 'GET /api/engines': [kokoro()] });
  await user.click(await screen.findByRole('button', { name: 'Preview Italic text rule' }));
  expect(await screen.findByText(/Your current voice uses its ordinary pace/)).toBeVisible();
  expect(button('Preview rule')).toBeDisabled();
  expect(button('Preview ordinary')).toBeEnabled();
  expect(calls.some((call) => call.method === 'POST')).toBe(false);
});

it('shows book-specific server rules and keeps visual indentation separate across navigation', async () => {
  const other = documentDetail({ id: 'b'.repeat(32), title: 'Another manuscript' });
  const { calls } = mockReaderApi(book, {
    ...readerRoutes(other),
    [`GET ${path}`]: { rules: [bold], revision: 'first' },
  });
  const user = userEvent.setup();
  const { container } = renderWithApp(
    <>
      <Link to={`/read/${book.id}`}>Open first book</Link>
      <Link to={`/read/${other.id}`}>Open other book</Link>
      <ReaderPage />
    </>,
    { path: '/read/:documentId', route: `/read/${book.id}` },
  );
  await user.click(await screen.findByText('Reading settings', { exact: true }));
  expect(await screen.findByText('0.85× pace · Active')).toBeVisible();
  const indent = () => screen.getByRole('checkbox', { name: 'Indent paragraphs' });
  await user.click(indent());
  const firstText = container.querySelector('.reader-text');
  expect(firstText?.querySelector('p')).toHaveClass('indent-[1.5em]');
  expect(firstText?.querySelector('h2')).not.toHaveClass('indent-[1.5em]');

  await user.click(screen.getByRole('link', { name: 'Open other book' }));
  expect(await screen.findByRole('heading', { name: other.title, level: 1 })).toBeVisible();
  expect(await screen.findByText(/Ordinary narration is on/)).toBeVisible();
  expect(indent()).not.toBeChecked();

  await user.click(screen.getByRole('link', { name: 'Open first book' }));
  expect(await screen.findByText('0.85× pace · Active')).toBeVisible();
  expect(indent()).toBeChecked();
  expect(
    calls.filter((call) => call.method === 'PUT' && call.path.endsWith('/narration-rules')),
  ).toEqual([]);
});
