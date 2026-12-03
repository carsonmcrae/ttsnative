// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify built-in slash command discovery in the assistant composer.
 * Scope: Search, focus, keyboard and pointer selection, validation, and no implicit submission.
 * Does NOT belong: Server command parsing, authorization, or model inference.
 */
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { assistantStream, model, runtimeSetup } from '@/test/assistant';
import { openAssistantPanel } from '@/test/assistantPanel';
import { json } from '@/test/render';
import type { AssistantSlashCommand } from './queries';

const BASE = '/api/local-assistant';
const REQUEST = BASE + '/commands';
const CATALOG = REQUEST + '/catalog';
const commands: AssistantSlashCommand[] = [
  {
    id: 'library',
    label: 'Open the Library',
    aliases: ['shelf'],
    description: 'Browse saved reading copies.',
    insertText: '/library',
    requiresApproval: true,
    usage: null,
    group: 'Navigation',
  },
  {
    id: 'voices',
    label: 'Open Voices',
    description: 'See available narrators.',
    insertText: '/voices',
    requiresApproval: true,
    usage: null,
    group: 'Navigation',
  },
  {
    id: 'search-library',
    label: 'Find a book',
    aliases: ['books'],
    description: 'Search books by title or author.',
    insertText: '/search-library [search text]',
    requiresApproval: false,
    group: 'Library',
  },
  {
    id: 'patch-chapter',
    label: 'Preview a manuscript edit',
    aliases: ['replace'],
    description: 'Review chapter changes before saving.',
    insertText: '/patch-chapter [JSON arguments]',
    requiresApproval: true,
    usage: '[JSON arguments]',
    group: 'Manuscripts',
  },
];

async function openCommands(routes: Record<string, unknown> = {}) {
  const mounted = await openAssistantPanel({
    ['GET ' + BASE + '/settings']: { enabled: false },
    ['GET ' + CATALOG]: { commands },
    ...routes,
  });
  const { panel } = mounted;
  const input = await panel.findByRole<HTMLTextAreaElement>('textbox', {
    name: 'Ask the assistant',
  });
  const list = async () => within(await panel.findByRole('listbox', { name: 'Slash commands' }));
  return { ...mounted, input, list };
}

it('opens at the first nonspace slash, filters aliases and descriptions, and selects an editable template', async () => {
  const { calls, input, list, panel, user } = await openCommands();
  expect(calls.some(({ path }) => path === CATALOG)).toBe(false);
  await user.type(input, 'ordinary /books');
  expect(panel.queryByRole('listbox')).not.toBeInTheDocument();
  await user.clear(input);
  await user.type(input, '  /bOoKs');
  const search = (await list()).getByRole('option', { name: /Find a book/ });
  expect(search).toBeVisible();
  expect(
    (await list()).queryByRole('option', { name: /Open the Library/ }),
  ).not.toBeInTheDocument();
  await user.click(search);
  expect(input).toHaveAccessibleDescription('Replace [search text] with your own details.');
  fireEvent.change(input, { target: { value: '/changes before' } });
  const change = (await list()).getByRole('option', {
    name: /Preview a manuscript edit.*Review required/,
  });
  await user.click(change);
  expect(input).toHaveFocus();
  expect(input).toHaveValue('/patch-chapter [JSON arguments]');
  expect(input.value.slice(input.selectionStart, input.selectionEnd)).toBe('[JSON arguments]');
  expect(panel.getByRole('button', { name: 'Send' })).toBeDisabled();
  fireEvent.submit(input.closest('form')!);
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
});

it('offers discovery on empty chat, wraps the active item and keeps Escape within the assistant', async () => {
  const { assistant, calls, input, list, panel, user } = await openCommands();
  await user.click(panel.getByRole('button', { name: 'Browse slash commands' }));
  expect(input).toHaveFocus();
  const options = await (await list()).findAllByRole('option');
  expect(input).toHaveAttribute('aria-activedescendant', options[0]!.id);
  await user.keyboard('{ArrowUp}');
  expect(input).toHaveAttribute('aria-activedescendant', options.at(-1)!.id);
  await user.keyboard('{ArrowDown}{ArrowDown}');
  expect(options[1]).toHaveAttribute('aria-selected', 'true');
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  expect(input).toHaveValue('/');
  await user.keyboard('{Escape}');
  expect(assistant).toBeVisible();
  expect(input).toHaveFocus();
  expect(panel.queryByRole('listbox')).not.toBeInTheDocument();
  await user.keyboard('narrat');
  expect((await list()).getByRole('option', { name: /Open Voices/ })).toBeVisible();
  await user.keyboard('{Enter}');
  expect(input).toHaveValue('/voices');
  expect(input.selectionStart).toBe(input.value.length);
  expect(input).toHaveFocus();
  expect(panel.queryByRole('listbox')).not.toBeInTheDocument();
  expect(panel.getByRole('button', { name: 'Send' })).toBeEnabled();
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
});

it('selects the first nonempty placeholder within a single template line', async () => {
  const insertText = '/search-library [] [ignored\rremainder] [ignored\nremainder] [search [text]';
  const { input, list, user } = await openCommands({
    ['GET ' + CATALOG]: { commands: [{ ...commands[2], insertText }] },
  });
  await user.type(input, '/books');
  await user.click((await list()).getByRole('option', { name: /Find a book/ }));
  expect(input.value.slice(input.selectionStart, input.selectionEnd)).toBe('[search [text]');
});

it('recovers from catalog failure and keeps long slash arguments outside the optional model context', async () => {
  let complete!: (response: Response) => void;
  const waiting = new Promise<Response>((resolve) => {
    complete = resolve;
  });
  let attempts = 0;
  const { calls, input, list, panel, user } = await openCommands({
    ['GET ' + CATALOG]: () => (++attempts === 1 ? waiting : { commands }),
    ['GET ' + BASE + '/settings']: { enabled: true, rememberChat: true },
    ['GET ' + BASE + '/setup']: runtimeSetup(),
    ['GET ' + BASE + '/conversation']: { turns: [] },
    ['PUT ' + BASE + '/conversation']: (_url: URL, init: RequestInit) =>
      JSON.parse(String(init.body)),
    ['POST ' + REQUEST]: { content: 'Review the proposed changes.' },
    ['POST ' + BASE + '/chat/stream']: () => assistantStream({ content: 'A more concise draft.' }),
  });
  await user.type(input, '/');
  expect(await panel.findByText('Loading commands…')).toBeVisible();
  await act(() =>
    complete(json({ error: { code: 'offline', message: 'Temporary failure' } }, 503)),
  );
  expect(await panel.findByText('Couldn’t load commands.')).toBeVisible();
  const report = panel.getByRole<HTMLAnchorElement>('link', { name: 'Report on GitHub' });
  expect(new URL(report.href).searchParams.get('diagnostics')).toContain('http_503');
  panel.getByRole('button', { name: 'Retry commands' }).focus();
  await user.keyboard('{Enter}');
  await list();
  fireEvent.change(input, { target: { value: '/none match' } });
  expect(panel.getByText('No matching commands.')).toBeVisible();
  await user.keyboard('{Enter}');
  expect(input).toHaveValue('/none match');
  expect(calls.some(({ method, path }) => method === 'POST' && path === BASE + '/commands')).toBe(
    false,
  );
  fireEvent.change(input, { target: { value: '/replace' } });
  await user.keyboard('{Enter}');
  const command = '/patch-chapter ' + JSON.stringify({ text: '\\'.repeat(4000) });
  fireEvent.change(input, { target: { value: command } });
  expect(input).toHaveAttribute('maxlength', '8128');
  expect(panel.queryByRole('listbox')).not.toBeInTheDocument();
  const send = panel.getByRole('button', { name: 'Send' });
  expect(send).toBeEnabled();
  await user.click(send);
  expect(await panel.findByText('Review the proposed changes.')).toBeVisible();
  const request = calls.find(({ path }) => path === REQUEST);
  expect(JSON.parse(String(request?.body))).toMatchObject({ command });
  await waitFor(() => {
    const stored = calls.find(
      ({ path, method }) => path.endsWith('/conversation') && method === 'PUT',
    );
    expect(JSON.parse(String(stored?.body))).toMatchObject({
      turns: [
        { role: 'user', content: command },
        { role: 'assistant', content: 'Review the proposed changes.' },
      ],
    });
  });
  await user.click(panel.getByRole('button', { name: 'Use a writing model' }));
  await panel.findByRole('combobox', { name: 'Writing model' });
  fireEvent.change(panel.getByRole('textbox', { name: 'Ask the assistant' }), {
    target: { value: 'Revise my previous line.' },
  });
  await user.click(panel.getByRole('button', { name: 'Send' }));
  expect(await panel.findByText('A more concise draft.')).toBeVisible();
  const modelRequest = calls.find(({ path }) => path.endsWith('/chat/stream'));
  expect(JSON.parse(String(modelRequest?.body))).toMatchObject({
    messages: [
      { role: 'assistant', content: 'Review the proposed changes.' },
      { role: 'user', content: 'Revise my previous line.' },
    ],
  });
});

it('keeps slash typing as plain text when using a local writing model', async () => {
  const { calls, panel, user } = await openCommands({
    ['GET ' + BASE + '/settings']: { enabled: true },
    ['GET ' + BASE + '/setup']: runtimeSetup(),
  });
  await user.click(panel.getByRole('button', { name: 'Use a writing model' }));
  expect(await panel.findByRole('combobox', { name: 'Writing model' })).toHaveValue(model);
  const input = panel.getByRole('textbox', { name: 'Ask the assistant' });
  await user.type(input, '/books');
  expect(input).toHaveValue('/books');
  expect(input).not.toHaveAttribute('aria-autocomplete');
  expect(panel.queryByRole('button', { name: 'Browse slash commands' })).not.toBeInTheDocument();
  expect(panel.queryByRole('listbox')).not.toBeInTheDocument();
  expect(calls.some(({ path }) => path === CATALOG)).toBe(false);
});

it('accepts a complete typed slash command without choosing a suggestion', async () => {
  const { calls, input, list, panel, user } = await openCommands({
    ['POST ' + REQUEST]: { content: 'Search finished.' },
  });
  await user.type(input, '/books');
  expect((await list()).getByRole('option', { name: /Find a book/ })).toBeVisible();
  await user.keyboard(' The Lighthouse');
  expect(panel.queryByRole('listbox')).not.toBeInTheDocument();
  expect(input).toHaveValue('/books The Lighthouse');
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  await user.click(panel.getByRole('button', { name: 'Send' }));
  expect(await panel.findByText('Search finished.')).toBeVisible();
  expect(JSON.parse(String(calls.find(({ path }) => path === REQUEST)?.body))).toMatchObject({
    command: '/books The Lighthouse',
  });
});
