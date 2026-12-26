// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for browsing, previewing and choosing voices in the voice library.
 * Scope: Catalog sorting and filters, optional pack readiness, the standard-sample preview, stopping and
 *   finishing previews, superseded and failed previews, choosing the reading voice (with and without
 *   saved preferences), voice card details, and loading/empty/error states.
 * Does NOT belong: Creating custom voices (features/studio tests).
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as lan from '@/features/lan/LanIndicator';
import { json, kokoro, mockApi, preferences, renderWithApp, voice } from '@/test/render';
import { creditGroups, VoiceCredits } from './VoiceCredits';
import VoiceLibraryPage from './VoiceLibraryPage';

const FAVORITES = 'ltts.voiceFavorites';

afterEach(() => {
  localStorage.removeItem(FAVORITES);
  vi.unstubAllGlobals();
});

const KOKORO_LINE = 'Synthetic voice · Kokoro-82M, Apache-2.0';
const KOKORO_FULL =
  'Synthetic voice from the Kokoro-82M model by hexgrad (Apache-2.0). Not a recording of a person.';

const voices = [
  voice({ description: 'Warm and clear.', credit: KOKORO_LINE, attribution: KOKORO_FULL }),
  voice({ id: 'kokoro:bm_george', name: 'George', language: 'English (UK)', gender: 'male', credit: KOKORO_LINE, attribution: KOKORO_FULL }),
  voice({ id: 'piper:x', name: 'Xavier', engineId: 'piper', language: 'French', gender: 'male', qualityGrade: null }),
  voice({ id: 'custom:me', name: 'Me', category: 'custom', engineId: 'chatterbox', language: 'English', gender: 'unspecified', credit: 'Synthetic clone · Test, MIT' }),
]; // prettier-ignore

const audio = () => new Response(new Blob(['wav']), { headers: { 'X-Audio-Url': '/api/audio/k' } });

function api(overrides: Record<string, unknown> = {}) {
  return mockApi({
    'GET /api/engines': [kokoro()],
    'GET /api/preferences': preferences,
    'GET /api/voices': voices,
    'PUT /api/preferences': (_url: URL, init: RequestInit) => JSON.parse(String(init.body)),
    'POST /api/voices/': audio,
    ...overrides,
  });
}

async function renderVoices() {
  const user = userEvent.setup();
  const { unmount } = renderWithApp(<VoiceLibraryPage />);
  await screen.findByRole('button', { name: 'Preview George' });
  // A card heading is the name, then a badge for the default voice.
  const names = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.firstChild?.textContent);
  return { user, names, unmount };
} // prettier-ignore

async function openCatalogFilters(user: ReturnType<typeof userEvent.setup>) {
  const toggle = screen.getByRole('button', { name: /^Filters & sort/ });
  await user.click(toggle);
  return toggle;
}

describe('Voice library filters', () => {
  it('loads a language filter from an approved in-app navigation link and can reset it', async () => {
    api();
    const user = userEvent.setup();
    renderWithApp(<VoiceLibraryPage />, {
      path: '/voices',
      route: '/voices?language=English+%28UK%29',
    });
    expect(await screen.findByRole('button', { name: 'Preview George' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Preview Heart' })).toBeNull();
    await openCatalogFilters(user);
    expect(screen.getByLabelText('Language')).toHaveValue('English (UK)');
    await user.click(screen.getByRole('button', { name: 'Reset filters and sort' }));
    expect(await screen.findByRole('button', { name: 'Preview Heart' })).toBeVisible();
  });

  it('opens the exact voice from global search and returns to the catalog', async () => {
    api();
    const user = userEvent.setup();
    renderWithApp(<VoiceLibraryPage />, {
      path: '/voices',
      route: '/voices?voice=kokoro%3Abm_george',
    });
    expect(await screen.findByRole('button', { name: 'Preview George' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Preview Heart' })).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Show all voices' }));
    expect(await screen.findByRole('button', { name: 'Preview Heart' })).toBeVisible();
  });

  it('narrows the list by search, language, gender and source', async () => {
    api();
    const { user, names } = await renderVoices();
    expect(names()).toEqual(['Heart', 'George', 'Xavier', 'Me']);
    await user.type(screen.getByRole('textbox', { name: 'Search voices' }), 'english');
    expect(names()).toEqual(['Heart', 'George', 'Me']);
    expect(screen.queryByRole('combobox', { name: 'Language' })).not.toBeInTheDocument();
    const toggle = await openCatalogFilters(user);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAccessibleName('Filters & sort');
    await user.selectOptions(screen.getByLabelText('Language'), 'English (UK)');
    expect(names()).toEqual(['George']);
    await user.selectOptions(screen.getByLabelText('Gender'), 'female');
    expect(screen.getByText('No voices match these filters')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Language'), 'all');
    await user.selectOptions(screen.getByLabelText('Gender'), 'all');
    await user.selectOptions(screen.getByLabelText('Source'), 'custom');
    expect(names()).toEqual(['Me']);
    expect(screen.getByText('Showing 1 of 4 voices.', { exact: false })).toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAccessibleName('Filters & sort, 1 active');
    expect(names()).toEqual(['Me']);
    await user.click(toggle);
    expect(screen.getByRole('combobox', { name: 'Source' })).toHaveValue('custom');
  });

  it('keeps favorite voices on this device and filters by Favorites independently of reading voice', async () => {
    // Old or manually damaged storage may contain duplicates or unsupported values.
    localStorage.setItem(FAVORITES, JSON.stringify([4, 'kokoro:bm_george', 'kokoro:bm_george']));
    const { calls } = api();
    const first = await renderVoices();
    expect(screen.getByRole('button', { name: 'Favorite George' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    screen.getByRole('button', { name: 'Favorite Heart' }).focus();
    await first.user.keyboard('[Space]');
    expect(JSON.parse(localStorage.getItem(FAVORITES) ?? '[]')).toEqual([
      'kokoro:bm_george',
      'kokoro:af_heart',
    ]);
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
    first.unmount();

    const second = await renderVoices();
    await openCatalogFilters(second.user);
    const filter = screen.getByLabelText('Favorites');
    await second.user.selectOptions(filter, 'saved');
    expect(second.names()).toEqual(['Heart', 'George']);
    await second.user.click(screen.getByRole('button', { name: 'Favorite George' }));
    expect(second.names()).toEqual(['Heart']);
    await second.user.click(screen.getByRole('button', { name: 'Reset filters and sort' }));
    expect(second.names()).toEqual(['Heart', 'George', 'Xavier', 'Me']);
    expect(screen.getByRole('button', { name: 'Favorite George' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: 'Favorite Heart' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows card details and lists languages alphabetically', async () => {
    api();
    const { user } = await renderVoices();
    await openCatalogFilters(user);
    const languages = within(screen.getByLabelText('Language')).getAllByRole('option');
    expect(languages.map((option) => option.textContent)).toEqual([
      'All languages',
      'English',
      'English (UK)',
      'English (US)',
      'French',
    ]);
    expect(screen.getByText('Warm and clear.')).toBeInTheDocument();
    expect(screen.getByText('French · male · Piper')).toBeInTheDocument();
    expect(screen.getByText('English · Chatterbox')).toBeInTheDocument();
  });

  it('says in words that a voice is unavailable instead of dimming its card', async () => {
    api({ 'GET /api/voices': [voices[0], { ...voices[1], available: false }] });
    await renderVoices();
    const george = screen.getByRole('heading', { level: 3, name: /^George/ }).closest('li');
    expect(within(george as HTMLElement).getByText('Engine not installed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Preview George' })).toBeDisabled();
    expect(george?.className).not.toMatch(/opacity-/); // dimming took its text below 4.5:1 contrast
  });

  it.each([
    ['piper', 'Piper'],
    ['chatterbox', 'Chatterbox'],
  ])('opens %s setup from an unavailable voice chip by keyboard', async (engineId, label) => {
    const { calls } = api({
      'GET /api/voices': [voice({ id: engineId + ':example', engineId, available: false })],
    });
    const { router } = renderWithApp(<VoiceLibraryPage />, { path: '/voices', route: '/voices' });
    const link = await screen.findByRole('link', {
      name: 'Engine not installed. Open ' + label + ' setup',
    });
    expect(link).toHaveAttribute('href', '/settings?engine=' + engineId + '#engines');
    link.focus();
    await userEvent.setup().keyboard('{Enter}');
    expect(router.state.location).toMatchObject({
      pathname: '/settings',
      search: '?engine=' + engineId,
      hash: '#engines',
    });
    expect(calls.every(({ method }) => method === 'GET')).toBe(true);
  });

  it('sorts and filters published grades including modifiers and ungraded voices', async () => {
    api({
      'GET /api/voices': [
        { ...voices[1], qualityGrade: 'A-' },
        voices[2],
        voice({ id: 'kokoro:af_sky', name: 'Sky', qualityGrade: 'C-' }),
        voice({ id: 'kokoro:af_aoede', name: 'Aoede', qualityGrade: ' c+ ' }),
        voice({
          id: 'another:alternate',
          engineId: 'another',
          name: 'Alternate',
          qualityGrade: 'Tier 1',
        }),
        voices[0],
        voice({ id: 'kokoro:bm_george2', name: 'Alistair', qualityGrade: 'C' }),
      ],
    });
    const { user, names } = await renderVoices();
    await openCatalogFilters(user);
    const sort = screen.getByLabelText('Sort by');
    const grade = screen.getByLabelText('Upstream grade');
    expect(
      within(grade)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['All grades', 'A', 'A-', 'C+', 'C', 'C-', 'TIER 1', 'Ungraded']);
    await user.selectOptions(sort, 'grade');
    expect(names()).toEqual(['Heart', 'George', 'Aoede', 'Alistair', 'Sky', 'Alternate', 'Xavier']);
    await user.selectOptions(grade, 'C+');
    expect(names()).toEqual(['Aoede']);
    await user.selectOptions(grade, 'ungraded');
    expect(names()).toEqual(['Xavier']);
    expect(screen.getByText('Ungraded', { selector: 'span' })).toBeVisible();
    const passage = screen.getByLabelText('Comparison passage');
    await user.type(passage, 'Use the same sentence for each voice.');
    await user.click(screen.getByRole('button', { name: 'Reset filters and sort' }));
    expect(sort).toHaveValue('catalog');
    expect(passage).toHaveValue('Use the same sentence for each voice.');
    expect(names().slice(0, 2)).toEqual(['George', 'Xavier']);
    await user.selectOptions(sort, 'name');
    expect(names().slice(0, 3)).toEqual(['Alistair', 'Alternate', 'Aoede']);
  });

  it('finds optional pack voices by source, engine and availability, with a local setup link', async () => {
    api({
      'GET /api/voices': [
        ...voices,
        voice({
          id: 'piper:kristin',
          name: 'Kristin',
          engineId: 'piper',
          qualityGrade: null,
          available: false,
        }),
      ],
    });
    const { user, names } = await renderVoices();
    expect(screen.getByRole('link', { name: 'Open Engines & models' })).toHaveAttribute(
      'href',
      '/settings#engines',
    );
    await openCatalogFilters(user);
    await user.selectOptions(screen.getByLabelText('Source'), 'optional');
    expect(names()).toEqual(['Xavier', 'Kristin']);
    await user.selectOptions(screen.getByLabelText('Availability'), 'available');
    expect(names()).toEqual(['Xavier']);
    expect(screen.getByRole('button', { name: 'Preview Xavier' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Use for reading' })).toBeEnabled();
    await user.selectOptions(screen.getByLabelText('Source'), 'all');
    await user.selectOptions(screen.getByLabelText('Engine'), 'piper');
    await user.selectOptions(screen.getByLabelText('Availability'), 'unavailable');
    expect(names()).toEqual(['Kristin']);
    expect(screen.getByText('Optional pack', { selector: 'span' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Preview Kristin' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Use for reading' })).toBeDisabled();
  });

  it('tells a paired device where to install an unavailable pack', async () => {
    const local = vi.spyOn(lan, 'onThisComputer').mockReturnValue(false);
    try {
      api({ 'GET /api/voices': [voices[1], { ...voices[2], available: false }] });
      await renderVoices();
      expect(screen.getByText(/Install a Piper voice pack on the computer/)).toBeVisible();
      expect(screen.getByText('Install on host computer')).toBeVisible();
      expect(screen.queryByRole('link', { name: /Open Piper setup/ })).toBeNull();
      expect(screen.queryByRole('link', { name: 'Open Engines & models' })).toBeNull();
    } finally {
      local.mockRestore();
    }
  });
  it('shows an unavailable Russian voice under Optional pack with its own install link', async () => {
    api({
      'GET /api/voices': [
        ...voices,
        voice({
          id: 'piper-ru:denis',
          name: 'Denis',
          engineId: 'piper-ru',
          language: 'Russian (Russia)',
          languageCode: 'ru-ru',
          gender: 'male',
          available: false,
        }),
      ],
    });
    const { user, names } = await renderVoices();
    await openCatalogFilters(user);
    await user.selectOptions(screen.getByLabelText('Language'), 'Russian (Russia)');
    await user.selectOptions(screen.getByLabelText('Source'), 'optional');
    expect(names()).toEqual(['Denis']);
    expect(screen.getByRole('link', { name: /Open Piper Russian setup/ })).toHaveAttribute(
      'href',
      '/settings?engine=piper-ru#engines',
    );
    expect(screen.getByRole('button', { name: 'Preview Denis' })).toBeDisabled();
  });
});

describe('Voice credits', () => {
  it('shows a one-line credit on each card and the full wording once', async () => {
    api();
    await renderVoices();
    const heart = screen.getByRole('heading', { level: 3, name: /^Heart/ }).closest('li');
    expect(heart).not.toBeNull();
    expect(
      within(heart as HTMLElement).getByText(KOKORO_LINE, { exact: false }),
    ).toBeInTheDocument();
    expect(within(heart as HTMLElement).queryByText(KOKORO_FULL)).toBeNull(); // the long text isn't on the card
    const credits = screen.getByRole('region', { name: 'Voice credits' });
    expect(within(credits).getAllByText(KOKORO_FULL)).toHaveLength(1); // two voices share it, shown once
    expect(within(credits).getByText('· 2 voices')).toBeInTheDocument();
    expect(within(credits).getByText(/THIRD-PARTY-NOTICES\.txt/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Credits for Xavier' })).toBeNull(); // no credit, no link
    expect(screen.getByText('Synthetic clone · Test, MIT')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Credits for Me' })).toBeNull(); // nothing fuller to link to
  });

  it('takes the credits link on a card to the credits and moves focus there', async () => {
    api();
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const { user } = await renderVoices();
    await user.click(screen.getByRole('link', { name: 'Credits for George' }));
    expect(scrolled).toHaveBeenCalledWith({ block: 'start' });
    expect(screen.getByRole('heading', { level: 2, name: 'Voice credits' })).toHaveFocus();
    expect(window.location.hash).toBe(''); // the page's address doesn't change
  });

  it('names a single voice instead of counting it, and shows nothing without attributions', () => {
    const one = [
      voice({ name: 'Solo', credit: 'Synthetic voice · Test, MIT', attribution: 'Full text.' }),
    ];
    const { unmount } = render(<VoiceCredits voices={one} />);
    expect(screen.getByText('· Solo')).toBeInTheDocument();
    unmount();
    const { container } = render(<VoiceCredits voices={[voice()]} />);
    expect(container).toBeEmptyDOMElement();
    expect(creditGroups([voice({ attribution: 'Only full.' })])[0]?.credit).toBe('Only full.');
  });
});

describe('Voice previews', () => {
  it('submits the comparison passage and shows the local server error for that voice', async () => {
    const { calls } = api({
      'POST /api/voices/kokoro:af_heart': json(
        {
          error: { code: 'engine_unavailable', message: 'Voice files are missing.' },
        },
        503,
      ),
    });
    const { user } = await renderVoices();
    const passage = 'Read this same line.';
    await user.type(screen.getByLabelText('Comparison passage'), passage);
    await user.click(screen.getByRole('button', { name: 'Preview Heart' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Voice files are missing.');
    const request = calls.find((call) => call.method === 'POST');
    expect(JSON.parse(String(request?.body))).toEqual({ text: passage, pace: 1 });
    expect(screen.getByRole('button', { name: 'Preview George' })).toBeEnabled();
  });

  it('plays the standard sample, stops, and returns to idle when a preview ends', async () => {
    const { calls } = api();
    const { user } = await renderVoices();
    await user.click(screen.getByRole('button', { name: 'Preview Heart' }));
    const stop = await screen.findByRole('button', { name: 'Stop preview of Heart' });
    expect(JSON.parse(String(calls.find((call) => call.method === 'POST')?.body))).toEqual({
      text: null,
      pace: 1,
    });
    await user.click(stop);
    expect(screen.getByRole('button', { name: 'Preview Heart' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Preview Heart' }));
    await screen.findByRole('button', { name: 'Stop preview of Heart' });
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1); // reused audio
    const element = vi.mocked(HTMLMediaElement.prototype.play).mock.contexts.at(-1) as HTMLAudioElement;
    act(() => {
      fireEvent(element, new Event('ended'));
    });
    expect(await screen.findByRole('button', { name: 'Preview Heart' })).toBeInTheDocument();
  }); // prettier-ignore

  it('drops a superseded preview and explains a failed one', async () => {
    api({
      'GET /api/preferences': json({ error: { code: 'x', message: 'x' } }, 500),
      'POST /api/voices/kokoro:af_heart': (_url: URL, init: RequestInit) =>
        new Promise((_, reject) =>
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Superseded', 'AbortError')),
          ),
        ),
    });
    const { user } = await renderVoices();
    await user.click(screen.getByRole('button', { name: 'Preview Heart' }));
    expect(await screen.findByRole('button', { name: 'Cancel preview of Heart' })).toHaveTextContent('Generating…');
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error('Unsupported audio.'));
    await user.click(screen.getByRole('button', { name: 'Preview George' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unsupported audio.');
    expect(screen.getByRole('button', { name: 'Preview Heart' })).toBeEnabled();
  }); // prettier-ignore
});

it('keeps a cancelled preview idle when an earlier play promise resolves', async () => {
  api();
  const { user } = await renderVoices();
  let started = () => {};
  vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        started = resolve;
      }),
  );
  await user.click(screen.getByRole('button', { name: 'Preview Heart' }));
  const cancel = await screen.findByRole('button', { name: 'Cancel preview of Heart' });
  await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
  await user.click(cancel);
  await act(async () => started());
  expect(screen.getByRole('button', { name: 'Preview Heart' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Stop preview of Heart' })).toBeNull();
});

describe('Choosing the reading voice', () => {
  it('saves the chosen voice and confirms it', async () => {
    const { calls } = api();
    const { user } = await renderVoices();
    await user.click(within(screen.getAllByRole('listitem')[1] as HTMLElement).getByRole('button', { name: 'Use for reading' }));
    expect(await screen.findByText('George is now your reading voice')).toBeInTheDocument();
    await waitFor(() => expect(calls.some((call) => call.method === 'PUT')).toBe(true));
  }); // prettier-ignore

  it('still switches the player when preferences are unavailable', async () => {
    const { calls } = api({ 'GET /api/preferences': json({ error: { code: 'x', message: 'x' } }, 500) });
    const { user } = await renderVoices();
    const [first] = screen.getAllByRole('button', { name: 'Use for reading' });
    await user.click(first as HTMLElement);
    expect(await screen.findByText(/is now your reading voice/)).toBeInTheDocument();
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  }); // prettier-ignore
});

describe('Voice library states', () => {
  it('explains when voices cannot be loaded', async () => {
    const fetchVoices = vi
      .fn()
      .mockImplementation(() => json({ error: { code: 'down', message: 'Server busy.' } }, 503));
    api({ 'GET /api/voices': fetchVoices });
    renderWithApp(<VoiceLibraryPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load voicesServer busy.");
    fetchVoices.mockImplementation(() => json([]));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('No voices match these filters');
  });
});

it('stays idle when a superseded preview finishes preparing after cancellation', async () => {
  let reply = () => {};
  api({
    'POST /api/voices/kokoro:af_heart': () =>
      new Promise<Response>((resolve) => {
        reply = () =>
          resolve(
            new Response(null, {
              headers: { 'X-Audio-Url': '/test-late-audio', 'X-Audio-Duration': '1' },
            }),
          );
      }),
  });
  const { user } = await renderVoices();
  await user.click(screen.getByRole('button', { name: 'Preview Heart' }));
  await user.click(await screen.findByRole('button', { name: 'Cancel preview of Heart' }));
  await act(async () => reply());
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Preview Heart' })).toBeEnabled();
});
