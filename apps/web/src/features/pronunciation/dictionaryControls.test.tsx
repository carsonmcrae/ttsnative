// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify library dictionary maintenance from Settings.
 * Scope: Download links, file validation, confirmed clear, errors, and rule scope on paired devices.
 * Does NOT belong: Transactional storage behavior and audio synthesis.
 */
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { Pronunciation } from '@/api/types';
import * as host from '@/features/lan/LanIndicator';
import { json, mockApi, renderWithApp } from '@/test/render';
import { PronunciationSection } from './PronunciationSection';

const globalRule: Pronunciation = {
  id: '0'.repeat(32),
  word: 'Siofra',
  sayAs: 'SHEE-frah',
  matchCase: false,
  createdAt: '2026-10-27',
};
const documentRule: Pronunciation = {
  ...globalRule,
  id: '1'.repeat(32),
  word: 'gnocchi',
  sayAs: 'NYOH-kee',
  documentId: '2'.repeat(32),
  documentTitle: 'First chapter',
};
const payload = {
  format: 'ttsnative-pronunciation-dictionary',
  version: 1,
  rules: [{ word: 'quinoa', sayAs: 'KEEN-wah' }],
};

function jsonFile(content: string) {
  return Object.assign(new File([content], 'dictionary.json', { type: 'application/json' }), {
    text: () => Promise.resolve(content),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('downloads versioned JSON on the host and imports missing rules from a selected file', async () => {
  const { calls } = mockApi({
    'GET /api/pronunciations': [globalRule, documentRule],
    'POST /api/pronunciation-dictionary/import': { added: 1, skipped: 0 },
  });
  renderWithApp(<PronunciationSection />);
  const user = userEvent.setup();
  const tools = within(await screen.findByRole('region', { name: 'Dictionary tools' }));
  expect(tools.getByRole('link', { name: 'Download dictionary' })).toHaveAttribute(
    'href',
    '/api/pronunciation-dictionary',
  );
  const file = tools.getByLabelText('Choose pronunciation dictionary file');
  const chooseFile = vi.spyOn(file, 'click');
  await user.click(tools.getByRole('button', { name: 'Import dictionary' }));
  expect(chooseFile).toHaveBeenCalledOnce();
  fireEvent.change(file, { target: { files: [] } });
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  await user.upload(file, jsonFile(JSON.stringify(payload)));
  expect(await tools.findByText('Added 1 · Skipped 0')).toBeVisible();
  expect(calls.find(({ method }) => method === 'POST')?.body).toBe(JSON.stringify(payload));
});

it.each([
  ['malformed', '{oops', 'Choose a readable JSON pronunciation dictionary.'],
  [
    'oversized',
    ' '.repeat(2 * 1024 * 1024 + 1),
    'Choose a pronunciation dictionary no larger than 2 MB.',
  ],
])('rejects %s files before sending them to the local server', async (_, contents, message) => {
  const { calls } = mockApi({ 'GET /api/pronunciations': [] });
  renderWithApp(<PronunciationSection />);
  const files = await screen.findByLabelText('Choose pronunciation dictionary file');
  await userEvent.upload(files, jsonFile(contents));
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
});

it('confirms and clears only the current library-wide rule IDs, preserving per-document rules', async () => {
  let entries = [globalRule, documentRule];
  const { calls } = mockApi({
    'GET /api/pronunciations': () => entries,
    'POST /api/pronunciation-dictionary/clear': () => {
      entries = [documentRule];
      return new Response(null, { status: 204 });
    },
  });
  renderWithApp(<PronunciationSection />);
  const user = userEvent.setup();
  const open = await screen.findByRole('button', { name: 'Clear library dictionary…' });
  await user.click(open);
  const dialog = within(screen.getByRole('dialog', { name: 'Clear library dictionary?' }));
  expect(dialog.getByText(/Remove the library-wide pronunciation rules \(1\)/)).toBeVisible();
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  await user.click(open);
  await user.click(await screen.findByRole('button', { name: 'Clear library dictionary' }));
  expect(await screen.findByText('Library dictionary cleared.')).toBeVisible();
  expect(screen.getByText('gnocchi')).toBeVisible();
  expect(screen.queryByText('Siofra')).not.toBeInTheDocument();
  expect(calls.find(({ method }) => method === 'POST')?.body).toBe(
    JSON.stringify({ expectedRuleIds: [globalRule.id] }),
  );
  expect(open).toBeDisabled();
});

it('reports a stale clear, keeps visible rules and dismisses by keyboard', async () => {
  mockApi({
    'GET /api/pronunciations': [globalRule],
    'POST /api/pronunciation-dictionary/clear': json(
      { error: { code: 'pronunciation_dictionary_changed', message: 'The dictionary changed.' } },
      409,
    ),
  });
  renderWithApp(<PronunciationSection />);
  const user = userEvent.setup();
  const open = await screen.findByRole('button', { name: 'Clear library dictionary…' });
  await user.click(open);
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await user.click(open);
  await user.click(screen.getByRole('button', { name: 'Clear library dictionary' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The dictionary changed.');
  expect(screen.getByText('Siofra')).toBeVisible();
});

it('keeps dictionary maintenance on the host and respects existing rule deep links', async () => {
  vi.spyOn(host, 'onThisComputer').mockReturnValue(false);
  mockApi({ 'GET /api/pronunciations': [globalRule, documentRule] });
  renderWithApp(<PronunciationSection />, { route: '/?rule=' + documentRule.id });
  expect(await screen.findByText('gnocchi')).toBeVisible();
  expect(screen.queryByText('Siofra')).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Dictionary tools' })).not.toBeInTheDocument();
});
