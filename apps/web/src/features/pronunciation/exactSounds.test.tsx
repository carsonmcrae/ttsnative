// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for choosing the exact sounds of a word.
 * Scope: Starting from a familiar spelling and changing its vowel; typing IPA, what it says about a symbol
 *   that isn't one, and an answer overtaken by newer typing; the stressed vowel; spellings for a cloned
 *   reading voice, heard as they are chosen (never on a phone); which voice says exact sounds; starting
 *   again from an edited spelling; and rules saved, changed and heard with their sounds in both screens.
 * Does NOT belong: Respellings alone (pronunciation.test.tsx) or finding the sounds (server tests).
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pronunciation } from '@/api/types';
import { dictionaryRoutes, rule, sent, sounds, soundsRoute } from './dictionaryTestApi';
import { json, kokoro, mockApi, preferences, renderWithApp, voice } from '@/test/render';
import { FixPronunciationDialog } from './FixPronunciationDialog';
import { PronunciationSection } from './PronunciationSection';

afterEach(() => vi.unstubAllGlobals());

const DOVE = sounds('dˈʌv', ['d', '*ʌ', 'v'], ['duv']);
const DHOV = sounds('dˈoʊv', ['d', '*oʊ', 'v'], ['doave', 'dohv']);
const KNOWN = { dove: DOVE, dˈʌv: DOVE, dˈoʊv: DHOV, '/doʊv/': DHOV, doave: DHOV };
const cloned = voice({ id: 'chatterbox:me', engineId: 'chatterbox', name: 'Me' });

function open(rules: Pronunciation[] = [], overrides: Record<string, unknown> = {}) {
  const state = { rules };
  const api = mockApi({
    'GET /api/engines': [kokoro(), kokoro({ id: 'chatterbox', exactSounds: false })],
    'GET /api/preferences': preferences,
    'GET /api/voices': [voice(), cloned],
    ...dictionaryRoutes(state),
    'POST /api/pronunciations/sounds': soundsRoute(KNOWN),
    ...overrides,
  });
  renderWithApp(<PronunciationSection />);
  return { ...api, state, user: userEvent.setup() };
}

const field = (name: string) => screen.findByLabelText(name);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const previews = (calls: Parameters<typeof sent>[0]) =>
  sent(calls, 'POST', '/api/pronunciation-preview');
const showSounds = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByText('Choose the exact sounds'));

/** Picks the second spelling offered for the wanted sounds. */
async function chooseDohv(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await field('Say it as'), 'doave');
  await showSounds(user);
  await user.click(await screen.findByRole('radio', { name: 'dohv' }));
  expect(await field('Say it as')).toHaveValue('dohv');
}

describe('Choosing exact sounds', () => {
  it('explains the Chatterbox limitation before there are any suggested spellings', async () => {
    const { user } = open();
    await showSounds(user);
    expect(await field('IPA')).toHaveAccessibleDescription(
      /Chatterbox.*cloned.*can’t read IPA directly/,
    );
    expect(screen.queryByText('Spelling for cloned and designed voices')).toBeNull();
  });

  it('starts from a familiar word, changes its vowel and saves what each voice needs', async () => {
    const { calls, user } = open();
    await user.type(await field('Word or name'), 'DHOV');
    await user.type(await field('Say it as'), 'dove');
    await showSounds(user);
    const vowel = await field('Vowel 1');
    expect(vowel).toHaveDisplayValue('uh, as in cup');
    expect(screen.queryByLabelText('Stressed vowel')).not.toBeInTheDocument(); // only one vowel
    await user.selectOptions(vowel, 'oh, as in go');
    await waitFor(async () => expect(await field('Say it as')).toHaveValue('doave'));
    expect(await field('IPA')).toHaveValue('dˈoʊv');
    expect(await field('Say it as')).toHaveAccessibleDescription(/Built-in voices use the exact/);

    await user.click(button('Hear exact sounds (Heart)'));
    expect(await screen.findByText('Playing the exact sounds.')).toBeInTheDocument();
    await user.click(button('Add word'));
    const list = await screen.findByRole('list', { name: 'Saved pronunciations' });
    expect(within(list).getByRole('listitem')).toHaveTextContent('DHOV → doave /dˈoʊv/');
    expect(sent(calls, 'POST', '/api/pronunciations').at(-1)).toEqual({
      word: 'DHOV',
      sayAs: 'doave',
      ipa: 'dˈoʊv',
      matchCase: false,
      documentId: null,
    });
    await user.click(button('Hear DHOV')); // the same clip: the reading voice follows exact sounds
    expect(previews(calls)).toEqual([
      { voiceId: 'kokoro:af_heart', text: 'DHOV', respelling: false, pace: 1, ipa: 'dˈoʊv' },
    ]);
  });

  it('changes and removes the sounds of a saved rule', async () => {
    const { state, user } = open([{ ...rule('DHOV', 'doave'), ipa: 'dˈoʊv' }]);
    await user.click(await screen.findByRole('button', { name: 'Change DHOV' }));
    await showSounds(user);
    expect(await field('Vowel 1')).toHaveDisplayValue('oh, as in go');
    await user.click(button('Remove exact sounds'));
    expect(screen.queryByLabelText('Vowel 1')).not.toBeInTheDocument();
    expect(await field('IPA')).toHaveValue('');
    expect(screen.queryByRole('button', { name: /Hear exact sounds/ })).not.toBeInTheDocument();
    await user.click(button('Start from “doave”'));
    expect(await field('Vowel 1')).toBeVisible();
    await user.click(button('Save changes'));
    await waitFor(() => expect(state.rules[0]).toMatchObject({ sayAs: 'doave', ipa: null }));
  });

  it('reads typed IPA, explains a symbol that is not one and can be cleared', async () => {
    const { user } = open([], {
      'POST /api/pronunciations/sounds': async (url: URL, init: RequestInit) =>
        String(init.body).includes('DH')
          ? json({ error: { code: 'unknown_sound', message: '“D” isn’t a sound.' } }, 400)
          : soundsRoute(KNOWN)(url, init),
    });
    await user.type(await field('Word or name'), 'DHOV');
    const ipa = await field('IPA');
    await showSounds(user);
    await user.click(ipa);
    await user.paste('DH');
    expect(await screen.findByText('“D” isn’t a sound.')).toBeVisible();
    await user.clear(ipa);
    expect(screen.queryByText('“D” isn’t a sound.')).not.toBeInTheDocument();
    await user.paste('/doʊv/');
    await waitFor(async () => expect(await field('Say it as')).toHaveValue('doave'));
    expect(ipa).toHaveValue('/doʊv/'); // kept as typed
  });

  it('ignores an answer that newer typing overtook', async () => {
    const waiting: ((response: unknown) => void)[] = [];
    const { user } = open([], {
      'POST /api/pronunciations/sounds': () => new Promise((resolve) => waiting.push(resolve)),
    });
    const ipa = await field('IPA');
    await showSounds(user);
    await user.click(ipa);
    await user.paste('a');
    await user.paste('b');
    await user.paste('c');
    await waitFor(() => expect(waiting).toHaveLength(3));
    waiting[2]!(DHOV);
    expect(await field('Vowel 1')).toHaveDisplayValue('oh, as in go');
    waiting[0]!(DOVE);
    waiting[1]!(json({ error: { code: 'x', message: 'Too late.' } }, 400));
    await waitFor(async () => expect(await field('Say it as')).toHaveValue('doave'));
    expect(screen.queryByText('Too late.')).not.toBeInTheDocument();
  });

  it('moves the main stress and shows a vowel English does not have', async () => {
    const start = sounds('nˈjyˌoʊki', ['nj', '*y', ',oʊ', 'k', 'i'], []);
    const { calls, user } = open([], { 'POST /api/pronunciations/sounds': start });
    await user.type(await field('Word or name'), 'x');
    await showSounds(user);
    expect(await field('Vowel 1')).toHaveDisplayValue('y');
    const stress = await field('Stressed vowel');
    expect(stress).toHaveDisplayValue('Vowel 1 (y)');
    await user.selectOptions(stress, 'Vowel 2 (oh)');
    await waitFor(() =>
      expect(sent(calls, 'POST', '/api/pronunciations/sounds').at(-1)).toEqual({ ipa: 'njyˈoʊki' }),
    );
    expect(await field('Say it as')).toHaveValue('x'); // no spelling has these sounds: the word itself
    await user.type(await field('Say it as'), 'yz');
    await user.selectOptions(await field('Vowel 2'), 'uh, as in cup');
    await waitFor(() => expect(sent(calls, 'POST', '/api/pronunciations/sounds')).toHaveLength(3));
    expect(await field('Say it as')).toHaveValue('xyz');
  });

  it('leaves stress alone in a phrase, and asks for it when no vowel has it', async () => {
    const { user } = open([], {
      'POST /api/pronunciations/sounds': async (_url: URL, init: RequestInit) =>
        String(init.body).includes('two')
          ? sounds('ʌ oʊ', ['ʌ', ' ', 'oʊ'], [])
          : sounds('ʌdoʊ', ['ʌ', 'd', 'oʊ'], []),
    });
    const word = await field('Word or name');
    await user.type(word, 'two words');
    await showSounds(user);
    expect(await field('Vowel 2')).toBeVisible();
    expect(screen.queryByLabelText('Stressed vowel')).not.toBeInTheDocument();
    await user.clear(word);
    await user.type(word, 'one');
    await user.click(button('Start from “one”'));
    expect(await field('Stressed vowel')).toHaveDisplayValue('Choose…');
  });

  it('offers spellings to a cloned reading voice and plays each as it is chosen', async () => {
    const { calls, user } = open([{ ...rule('Rhone', 'rone'), ipa: 'ɹˈoʊn' }], {
      'GET /api/preferences': { ...preferences, defaultVoiceId: cloned.id },
    });
    await user.click(await screen.findByRole('button', { name: 'Hear Rhone' }));
    await waitFor(() => expect(previews(calls)).toHaveLength(1));
    const spelled = { voiceId: cloned.id, respelling: true };
    expect(previews(calls)[0]).toMatchObject({ ...spelled, text: 'rone' });

    await user.type(await field('Word or name'), 'DHOV');
    await chooseDohv(user);
    await waitFor(() => expect(previews(calls)).toHaveLength(2));
    expect(previews(calls)[1]).toMatchObject({ ...spelled, text: 'dohv' });
    // The cloned voice can't follow exact sounds, so they are heard in a built-in one.
    await user.click(button('Hear exact sounds (Heart)'));
    await waitFor(() => expect(previews(calls)).toHaveLength(3));
    expect(previews(calls)[2]).toMatchObject({ voiceId: 'kokoro:af_heart', ipa: 'dˈoʊv' });
  });

  it('chooses a spelling on a phone without asking for audio', async () => {
    vi.stubGlobal('location', { ...globalThis.location, hostname: '192.168.1.50' });
    const { calls, user } = open();
    await chooseDohv(user);
    expect(previews(calls)).toEqual([]);
  });

  it('hears exact sounds in another built-in voice, or in none when none is installed', async () => {
    const saved = [{ ...rule('DHOV', 'doave'), ipa: 'dˈoʊv' }];
    const kristin = voice({ id: 'piper:kristin', engineId: 'piper', name: 'Kristin' });
    const { user } = open(saved, {
      'GET /api/engines': [kokoro(), kokoro({ id: 'piper' })],
      'GET /api/voices': [voice({ available: false }), kristin],
    });
    await user.click(await screen.findByRole('button', { name: 'Change DHOV' }));
    expect(
      await screen.findByRole('button', { name: 'Hear exact sounds (Kristin)' }),
    ).toBeVisible();
  });

  it('opens on nothing until there is a word, and copes without a voice that follows sounds', async () => {
    const { calls, user } = open([{ ...rule('DHOV', 'doave'), ipa: 'dˈoʊv' }], {
      'GET /api/engines': () => json({ error: { code: 'x', message: 'No.' } }, 500),
      'GET /api/voices': () => json({ error: { code: 'x', message: 'No.' } }, 500),
    });
    await screen.findByRole('button', { name: 'Change DHOV' });
    await showSounds(user);
    expect(sent(calls, 'POST', '/api/pronunciations/sounds')).toEqual([]);
    await showSounds(user);
    await user.click(button('Change DHOV'));
    expect(screen.queryByRole('button', { name: /Hear exact sounds/ })).not.toBeInTheDocument();
    expect(button('Remove exact sounds')).toBeVisible();
  });

  it('starts the reader’s dialog from the saved sounds and saves them', async () => {
    const saved = { ...rule('DHOV', 'doave'), ipa: 'dˈoʊv' };
    const state = { rules: [saved] };
    const { calls } = mockApi({
      'GET /api/engines': [kokoro()],
      'GET /api/preferences': preferences,
      'GET /api/voices': [voice()],
      ...dictionaryRoutes(state),
    });
    const user = userEvent.setup();
    renderWithApp(
      <FixPronunciationDialog
        documentId={'b'.repeat(32)}
        word="DHOV"
        voiceId="kokoro:af_heart"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    expect(await screen.findByRole('button', { name: 'Hear exact sounds (Heart)' })).toBeVisible();
    await user.click(button('Save'));
    await waitFor(() =>
      expect(sent(calls, 'PUT', `/api/pronunciations/${saved.id}`)).toHaveLength(1),
    );
    expect(sent(calls, 'PUT', `/api/pronunciations/${saved.id}`)[0]).toMatchObject({
      ipa: 'dˈoʊv',
    });
  });
});
