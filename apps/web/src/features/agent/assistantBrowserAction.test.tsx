// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify approved in-app navigation and one-use narration handoff.
 * Scope: Same-app URL checks, back/forward safety and use of the ordinary reader.
 * Does NOT belong: Authorizing a model call or remote runtime tests.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { Route, Routes, useNavigate } from 'react-router';
import { expect, test, vi } from 'vitest';
import ReaderPage from '@/features/reader/ReaderPage';
import { documentDetail, mockReaderApi, renderWithApp } from '@/test/render';
import { styles } from '@/test/styledReader';
import { applyAssistantBrowserAction, takeAssistantRead } from './assistantBrowserAction';
import { useFailedAgentRead } from './useAgentRead';

const doc = documentDetail();
const reader = `/read/${doc.id}`;
const play = { kind: 'resume' as const, path: reader, documentId: doc.id, segmentIndex: 1 };

test('allows fixed local routes and language filters and rejects invalid targets', () => {
  const navigate = vi.fn();
  for (const path of ['/write', '/settings#local-assistant', '/voices?language=English+%28UK%29']) {
    expect(applyAssistantBrowserAction({ kind: 'navigate', path }, navigate)).toBe(true);
    expect(navigate).toHaveBeenLastCalledWith(path);
  }
  for (const path of [
    'https://example.invalid/',
    '//example.invalid',
    '/\\example.invalid/help',
    '/settings#bad!',
    '/voices#playback',
    '/voices?unexpected=value',
    '/voices?language=',
    '/voices?language=English&extra=1',
    '/read/' + 'a'.repeat(301),
    '/desktop-open',
    '/help?next=account',
  ]) {
    expect(applyAssistantBrowserAction({ kind: 'navigate', path }, navigate)).toBe(false);
  }
  for (const overrides of [
    { documentId: '' },
    { documentId: 'bad' },
    { path: '/library' },
    { voiceId: '/get' },
    { segmentIndex: null },
    { segmentIndex: -1 },
    { segmentIndex: 1.5 },
    { segmentIndex: 2_000_001 },
  ]) {
    expect(applyAssistantBrowserAction({ ...play, ...overrides }, navigate)).toBe(false);
  }
  expect(navigate).toHaveBeenCalledTimes(3);
});

test('consumes the handoff only for the matching visit and before expiration', () => {
  const navigate = vi.fn();
  const next = (index: number) => {
    const state = navigate.mock.calls[index]?.[1] as
      { state: { assistantReadKey: string } } | undefined;
    return state?.state.assistantReadKey;
  };
  expect(takeAssistantRead(null, doc.id)).toBeUndefined();
  expect(applyAssistantBrowserAction({ ...play, voiceId: 'kokoro:af_heart' }, navigate)).toBe(true);
  const key = next(0);
  expect(takeAssistantRead('different', doc.id)).toBeUndefined();
  expect(takeAssistantRead(key, 'f'.repeat(32))).toBeUndefined();
  expect(takeAssistantRead(key, doc.id)).toMatchObject({
    voiceId: 'kokoro:af_heart',
    segmentIndex: 1,
  });
  expect(takeAssistantRead(key, doc.id)).toBeUndefined();
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now);
  try {
    expect(applyAssistantBrowserAction(play, navigate)).toBe(true);
    const nextKey = next(1);
    vi.mocked(Date.now).mockReturnValue(now + 60_001);
    expect(takeAssistantRead(nextKey, doc.id)).toBeUndefined();
  } finally {
    vi.mocked(Date.now).mockRestore();
  }
});

function ConfirmedReadButton() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => applyAssistantBrowserAction(play, navigate)}>
      Resume book
    </button>
  );
}

function OpenWithoutAValidHandoff() {
  const navigate = useNavigate();
  useFailedAgentRead(doc.id, true);
  return (
    <button
      type="button"
      onClick={() => void navigate(reader, { state: { assistantReadKey: 'forged-key' } })}
    >
      Open reader without approval
    </button>
  );
}

function openReaderFrom(library: ReactNode) {
  const { calls } = mockReaderApi(doc, { [`GET /api/documents/${doc.id}/styles`]: styles() });
  const user = userEvent.setup();
  renderWithApp(
    <Routes>
      <Route path="/library" element={library} />
      <Route path="/read/:documentId" element={<ReaderPage />} />
    </Routes>,
    { path: '*', route: '/library' },
  );
  return { calls, user };
}

test('an approved resume opens the reader and synthesizes the chosen saved sentence', async () => {
  const { calls, user } = openReaderFrom(<ConfirmedReadButton />);
  await user.click(screen.getByRole('button', { name: 'Resume book' }));
  await waitFor(() =>
    expect(calls.some(({ path }) => path.endsWith('/segments/1/audio'))).toBe(true),
  );
  expect(calls.some(({ path }) => path.startsWith('/api/agent-reader/'))).toBe(false);
});

test('an ordinary visit cannot replay narration or acknowledge an absent handoff', async () => {
  const { calls, user } = openReaderFrom(<OpenWithoutAValidHandoff />);
  await user.click(screen.getByRole('button', { name: 'Open reader without approval' }));
  expect(await screen.findByRole('heading', { name: doc.title })).toBeVisible();
  expect(
    calls.some(({ path }) => path.endsWith('/audio') || path.startsWith('/api/agent-reader/')),
  ).toBe(false);
});
