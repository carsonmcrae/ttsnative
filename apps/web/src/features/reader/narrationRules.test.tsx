// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the rule editor through its accessible controls.
 * Scope: Rule independence, validation, server updates, preview and reader integration.
 * Does NOT belong: Audio quality, rule persistence internals or engine capabilities.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import type { NarrationRule, NarrationRulesUpdate } from '@/api/types';
import {
  documentDetail,
  json,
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

function fixture(
  initial: NarrationRule[] = [],
  extras: Record<string, unknown> = {},
  previewVoice = voiceId,
) {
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
      voiceId={previewVoice}
      pace={1.1}
      onChanged={onChanged}
      onPreview={onPreview}
    />,
  );
  return { user, onChanged, onPreview, calls, updates, queryClient };
}

const button = (name: string) => screen.getByRole('button', { name });

it('keeps the entered pace when a refetch takes the selected trigger', async () => {
  const { user, queryClient, updates } = fixture();
  await user.click(await screen.findByRole('button', { name: 'Add rule' }));
  const pace = screen.getByRole('spinbutton', { name: 'Speaking pace (×)' });
  await user.clear(pace);
  await user.type(pace, '1.25');
  act(() => {
    queryClient.setQueryData(['documents', book.id, 'narration-rules'], {
      rules: [bold],
      revision: 'from-another-editor',
    });
  });
  expect(await screen.findByText('This trigger already has a rule.')).toBeVisible();
  expect(button('Save rule')).toBeDisabled();
  await user.selectOptions(screen.getByRole('combobox', { name: 'Trigger' }), 'italic');
  expect(pace).toHaveValue(1.25);
  expect(button('Save rule')).toBeEnabled();
  await user.click(button('Cancel'));
  expect(updates).toEqual([]);
});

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

it('keeps the reset confirmation open until the book update finishes', async () => {
  let complete!: (value: unknown) => void;
  const pending = new Promise((resolve) => {
    complete = resolve;
  });
  const { user, calls, onChanged } = fixture([bold], { [`PUT ${path}`]: () => pending });
  await user.click(await screen.findByRole('button', { name: 'Reset to defaults' }));
  await user.click(button('Reset rules'));
  await user.keyboard('{Escape}');
  expect(screen.getByRole('dialog', { name: 'Reset narration rules?' })).toBeVisible();
  expect(calls.filter(({ method }) => method === 'PUT')).toHaveLength(1);
  complete({ rules: [], revision: 'reset' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await screen.findByText(/Ordinary narration is on/)).toBeVisible();
  expect(onChanged).toHaveBeenCalledOnce();
});

it('keeps an edit open and protects every occupied trigger while saving', async () => {
  let complete!: (value: unknown) => void;
  const pending = new Promise((resolve) => {
    complete = resolve;
  });
  const heading: NarrationRule = { trigger: 'heading', enabled: true, value: 600 };
  const rules = [bold, italic, paragraph, heading];
  const { user, calls } = fixture(rules, { [`PUT ${path}`]: () => pending });
  expect(await screen.findByRole('button', { name: 'Add rule' })).toBeDisabled();
  await user.click(button('Edit Bold text rule'));
  const dialog = within(screen.getByRole('dialog', { name: 'Edit narration rule' }));
  const submit = dialog.getByRole('button', { name: 'Save rule' });
  act(() => {
    submit.click();
    submit.click();
  });
  await user.keyboard('{Escape}');
  expect(dialog.getByRole('combobox', { name: 'Trigger' })).toBeDisabled();
  expect(calls.filter(({ method }) => method === 'PUT')).toHaveLength(1);
  complete({ rules, revision: 'saved' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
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
  await user.click(await screen.findByRole('button', { name: 'Preview ordinary' }));
  await waitFor(() => expect(onPreview).toHaveBeenCalledTimes(3));
  const clip = vi.mocked(HTMLMediaElement.prototype.play).mock.contexts.at(-1) as HTMLAudioElement;
  await user.click(button('Stop preview'));
  expect(vi.mocked(HTMLMediaElement.prototype.pause).mock.contexts.at(-1)).toBe(clip);
  fireEvent(clip, new Event('pause'));
  expect(await screen.findByRole('button', { name: 'Preview ordinary' })).toBeVisible();
  expect(onPreview).toHaveBeenCalledTimes(3);
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  const sent = calls
    .filter((call) => call.method === 'POST')
    .map((call) => JSON.parse(String(call.body)) as unknown);
  expect(sent).toEqual([
    { rule: italic, voiceId, pace: 1.1, original: true },
    { rule: italic, voiceId, pace: 1.1, original: false },
  ]);
  expect(updates).toHaveLength(0);
});

it('can change a new pause rule back to a pace rule without saving an invalid value', async () => {
  const { user, updates } = fixture();
  await user.click(await screen.findByRole('button', { name: 'Add rule' }));
  const trigger = screen.getByRole('combobox', { name: 'Trigger' });
  await user.selectOptions(trigger, 'paragraph');
  expect(screen.getByRole('spinbutton', { name: 'Extra pause (seconds)' })).toHaveValue(0.4);
  await user.selectOptions(trigger, 'italic');
  const pace = screen.getByRole('spinbutton', { name: 'Speaking pace (×)' });
  expect(pace).toHaveValue(0.85);
  await user.clear(pace);
  await user.type(pace, '0.83');
  expect(button('Save rule')).toBeDisabled();
  expect(updates).toEqual([]);
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Add narration rule' })).not.toBeInTheDocument();
});

it('can retry loading rules and keeps existing rules after failed updates and resets', async () => {
  let loaded = false;
  const failure = (message: string) =>
    new Response(JSON.stringify({ error: { code: 'unavailable', message } }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  const { user } = fixture([], {
    [`GET ${path}`]: () =>
      loaded ? { rules: [bold, italic], revision: 'first' } : failure('Rules could not load.'),
    [`PUT ${path}`]: () => failure('Rules could not save.'),
  });
  expect(await screen.findByText('Rules could not load.')).toBeVisible();
  loaded = true;
  await user.click(button('Retry'));
  expect(await screen.findByText('0.85× pace · Active')).toBeVisible();

  await user.click(button('Disable Bold text rule'));
  expect(await screen.findByText('Rules could not save.')).toBeVisible();
  expect(screen.getByText('0.85× pace · Active')).toBeVisible();
  await user.click(button('Reset to defaults'));
  const reset = within(screen.getByRole('dialog', { name: 'Reset narration rules?' }));
  await user.click(reset.getByRole('button', { name: 'Reset rules' }));
  expect(await reset.findByText('Rules could not save.')).toBeVisible();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Reset narration rules?' })).toBeNull();

  await user.click(button('Add rule'));
  expect(screen.getByRole('combobox', { name: 'Trigger' })).toHaveValue('paragraph');
  expect(screen.getByRole('spinbutton', { name: 'Extra pause (seconds)' })).toHaveValue(0.4);
});

it('keeps a saved pace editable when the rule includes a legacy gain setting', async () => {
  const { user, updates } = fixture([{ ...bold, emphasis: 'moderate' }, italic]);
  expect(await screen.findByText('0.85× pace · Active')).toBeVisible();
  await user.click(button('Edit Bold text rule'));
  expect(screen.queryByLabelText('Emphasis')).not.toBeInTheDocument();
  const pace = screen.getByRole('spinbutton', { name: 'Speaking pace (×)' });
  expect(pace).toHaveValue(0.85);
  await user.clear(pace);
  await user.type(pace, '0.75');
  expect(button('Preview rule')).toBeEnabled();
  await user.click(button('Save rule'));
  expect(await screen.findByText('0.75× pace · Active')).toBeVisible();
  expect(updates.at(-1)?.rules).toEqual([italic, { ...bold, value: 0.75 }]);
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

it('preserves book rules if another device edits them and the refresh also fails', async () => {
  const updates: NarrationRulesUpdate[] = [];
  const { user } = fixture([bold], {
    [`GET ${path}`]: () =>
      updates.length === 1
        ? json({ error: { code: 'offline', message: 'Refresh unavailable.' } }, 503)
        : { rules: [bold], revision: 'first' },
    [`PUT ${path}`]: (_url: URL, init: RequestInit) => {
      updates.push(JSON.parse(String(init.body)) as NarrationRulesUpdate);
      return json({ error: { code: 'narration_rules_changed', message: 'Rules changed.' } }, 409);
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Disable Bold text rule' }));
  expect(await screen.findByText('Refresh unavailable.')).toBeVisible();
  expect(screen.getByText('0.85× pace · Active')).toBeVisible();
  expect(updates).toEqual([{ rules: [{ ...bold, enabled: false }], expectedRevision: 'first' }]);
});

it('refreshes a conflicting quick toggle before retrying with the new revision', async () => {
  const updates: NarrationRulesUpdate[] = [];
  const { user } = fixture([bold], {
    [`GET ${path}`]: () =>
      updates.length === 0
        ? { rules: [bold], revision: 'first' }
        : { rules: [bold, italic], revision: 'other-editor' },
    [`PUT ${path}`]: (_url: URL, init: RequestInit) => {
      const update = JSON.parse(String(init.body)) as NarrationRulesUpdate;
      updates.push(update);
      return updates.length === 1
        ? json({ error: { code: 'narration_rules_changed', message: 'Rules changed.' } }, 409)
        : { rules: update.rules, revision: 'saved' };
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Disable Bold text rule' }));
  expect(await screen.findByText('1.15× pace · Disabled')).toBeVisible();
  await user.click(button('Disable Bold text rule'));
  expect(await screen.findByText('0.85× pace · Disabled')).toBeVisible();
  expect(updates.at(-1)).toEqual({
    rules: [italic, { ...bold, enabled: false }],
    expectedRevision: 'other-editor',
  });
});

it('asks for a reading voice before preparing any preview audio', async () => {
  const { user, calls } = fixture([paragraph], {}, '');
  await user.click(await screen.findByRole('button', { name: 'Preview Paragraph boundary rule' }));
  expect(screen.getByText('Choose a reading voice to preview.')).toBeVisible();
  expect(button('Preview ordinary')).toBeDisabled();
  expect(button('Preview rule')).toBeDisabled();
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
});

it('blocks duplicate preview requests and restores keyboard focus when the preview closes', async () => {
  let finish!: (response: Response) => void;
  const clip = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const { user, calls } = fixture([italic], { [`POST ${path}/preview`]: () => clip });
  const opener = await screen.findByRole('button', { name: 'Preview Italic text rule' });
  await user.click(opener);
  await user.click(button('Preview ordinary'));
  expect(button('Preview rule')).toBeDisabled();
  await user.click(button('Preview rule'));
  expect(calls.filter(({ method }) => method === 'POST')).toHaveLength(1);
  finish(new Response(null, { headers: { 'X-Audio-Url': '/api/audio/ordinary' } }));
  expect(await screen.findByRole('button', { name: 'Stop preview' })).toBeVisible();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(opener).toHaveFocus());
});

it('retries preview preparation and lets a blocked audio clip play again without resynthesis', async () => {
  const { user, calls } = fixture([italic], {
    [`POST ${path}/preview`]: vi
      .fn()
      .mockReturnValueOnce(
        new Response(
          JSON.stringify({ error: { code: 'unavailable', message: 'Preview unavailable.' } }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      )
      .mockImplementation(
        () => new Response(null, { headers: { 'X-Audio-Url': '/api/audio/ordinary' } }),
      ),
  });
  await user.click(await screen.findByRole('button', { name: 'Preview Italic text rule' }));
  await user.click(button('Preview ordinary'));
  expect(await screen.findByText('Preview unavailable.')).toBeVisible();
  vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error('Sound blocked'));
  await user.click(button('Preview ordinary'));
  expect(await screen.findByText('The preview could not play. Try again.')).toBeVisible();
  await user.click(button('Preview ordinary'));
  expect(await screen.findByRole('button', { name: 'Stop preview' })).toBeVisible();
  expect(
    calls.filter(({ method, path: url }) => method === 'POST' && url === path + '/preview'),
  ).toHaveLength(2);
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

it('pauses active book narration before playing a rule preview', async () => {
  mockReaderApi(book, {
    [`GET ${path}`]: { rules: [paragraph], revision: 'first' },
    [`POST ${path}/preview`]: () =>
      new Response(null, { headers: { 'X-Audio-Url': '/api/audio/paragraph-preview' } }),
  });
  const user = userEvent.setup();
  const { media } = renderWithApp(<ReaderPage />, {
    path: '/read/:documentId',
    route: `/read/${book.id}`,
  });
  await user.click(await screen.findByRole('button', { name: 'Sentence 2.' }));
  await waitFor(() => expect(media.play).toHaveBeenCalledOnce());
  await user.click(screen.getByText('Reading settings', { exact: true }));
  await user.click(await screen.findByRole('button', { name: 'Preview Paragraph boundary rule' }));
  media.pause.mockClear();
  await user.click(button('Preview rule'));
  expect(await screen.findByRole('button', { name: 'Stop preview' })).toBeVisible();
  expect(media.pause).toHaveBeenCalledOnce();
});
