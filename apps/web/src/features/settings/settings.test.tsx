// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for the Settings screen's preferences and system sections.
 * Scope: Saving playback preferences (voice, speed, pace, export format, follow-along) and applying
 *   them to the player, deep links to a section, storage usage with cache clearing, the
 *   network-exposure warning, version details and copying diagnostics (success and failure).
 * Does NOT belong: The theme switch and diagnostics text (src/test/screens.test.tsx).
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as lan from '@/features/lan/LanIndicator';
import { DEFAULT_READING_TEXT, readReadingText } from '@/lib/readingText';
import { preferences } from '@/test/render';
import { api, failure, renderSettings, system } from '@/test/settings';
import { diagnosticsReport } from './SystemSections';

afterEach(() => vi.unstubAllGlobals());

describe('Reading text', () => {
  it('changes the size, spacing, letter spacing and typeface of the reading text on this device', async () => {
    api();
    const { user } = renderSettings();
    const appearance = await screen.findByRole('region', { name: 'Appearance' });
    await user.click(within(appearance).getByText('Reading appearance'));
    await user.click(within(appearance).getByRole('radio', { name: 'Large' }));
    await user.click(within(appearance).getByRole('radio', { name: 'Relaxed' }));
    await user.click(within(appearance).getByRole('radio', { name: 'Sans serif' }));
    await user.click(within(appearance).getByRole('radio', { name: 'Wider' }));
    const preview = within(appearance).getByLabelText('Reading text preview');
    expect(preview).toHaveAttribute('data-typeface', 'sans');
    expect(preview.style.getPropertyValue('--reader-scale')).toBe('1.15');
    expect(preview.style.getPropertyValue('--reader-leading')).toBe('2.05');
    expect(preview.style.getPropertyValue('--reader-tracking')).toBe('0.06em');
    expect(preview.style.getPropertyValue('--reader-word-spacing')).toBe('0.16em');
    const highlighting = screen.getByLabelText('Playback highlighting');
    await user.selectOptions(highlighting, 'off');
    fireEvent.change(highlighting, { target: { value: 'invalid' } });
    expect(JSON.parse(localStorage.getItem('ltts.readingText') ?? '{}')).toEqual({
      ...DEFAULT_READING_TEXT,
      size: 'large',
      spacing: 'relaxed',
      typeface: 'sans',
      letters: 'wide',
      highlight: 'off',
    });
  });

  it('restores only the device appearance defaults', async () => {
    const { calls } = api();
    const { user } = renderSettings();
    await user.click(screen.getByRole('radio', { name: 'Neutral Dark' }));
    await user.click(screen.getByRole('radio', { name: 'High' }));
    await user.click(screen.getByText('Reading appearance'));
    await user.click(screen.getByRole('radio', { name: 'Large' }));
    localStorage.setItem('another-setting', 'preserved');
    await user.click(screen.getByRole('button', { name: 'Restore appearance defaults' }));
    await user.click(screen.getByRole('button', { name: 'Restore appearance' }));
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Standard' })).toBeChecked();
    expect(readReadingText()).toEqual(DEFAULT_READING_TEXT);
    expect(localStorage.getItem('another-setting')).toBe('preserved');
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it('turns on high contrast for this device, and follows the system otherwise', async () => {
    api();
    const { user } = renderSettings();
    const appearance = await screen.findByRole('region', { name: 'Appearance' });
    const html = document.documentElement;
    expect(html).not.toHaveClass('contrast-more');
    await user.click(within(appearance).getByRole('radio', { name: 'High' }));
    expect(html).toHaveClass('contrast-more');
    expect(localStorage.getItem('ltts.contrast')).toBe('more');
    await user.click(within(appearance).getByRole('radio', { name: 'Standard' }));
    expect(html).not.toHaveClass('contrast-more');
  });

  it('reads only sensible saved values and still applies a change without storage', async () => {
    localStorage.setItem(
      'ltts.readingText',
      JSON.stringify({ size: 'huge', spacing: 'compact', typeface: 7 }),
    );
    expect(readReadingText()).toEqual({
      ...DEFAULT_READING_TEXT,
      spacing: 'compact',
    });
    localStorage.setItem('ltts.readingText', '{not json');
    expect(readReadingText()).toEqual(DEFAULT_READING_TEXT);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    api();
    const { user } = renderSettings();
    const appearance = await screen.findByRole('region', { name: 'Appearance' });
    await user.click(within(appearance).getByText('Reading appearance'));
    await user.click(within(appearance).getByRole('radio', { name: 'Extra large' }));
    expect(within(appearance).getByRole('radio', { name: 'Extra large' })).toBeChecked();
  });
});

describe('Playback preferences', () => {
  it('saves each preference and applies it to the player', async () => {
    const { calls } = api();
    const { user, player } = renderSettings('/settings#playback');
    const playback = await screen.findByRole('region', { name: 'Playback' });
    const voiceSelect = await within(playback).findByLabelText('Default voice');
    expect(await within(voiceSelect).findByRole('option', { name: /Me · English \(not installed\)/ })).toBeDisabled();
    await user.selectOptions(voiceSelect, 'kokoro:bm_george');
    await user.selectOptions(within(playback).getByLabelText('Playback speed'), '1.5');
    await user.selectOptions(within(playback).getByLabelText('Export format'), 'wav');
    await user.click(within(playback).getByRole('switch', { name: 'Follow along while listening' }));
    const pace = within(playback).getByRole('slider', { name: 'Speaking pace' });
    act(() => pace.focus());
    await user.keyboard('{ArrowRight}');
    const saved = calls
      .filter((call) => call.method === 'PUT')
      .map((call) => JSON.parse(String(call.body)) as Record<string, unknown>);
    expect(saved).toEqual([
      expect.objectContaining({ defaultVoiceId: 'kokoro:bm_george' }),
      expect.objectContaining({ playbackRate: 1.5 }),
      expect.objectContaining({ exportFormat: 'wav' }),
      expect.objectContaining({ autoScroll: false }),
      expect.objectContaining({ pace: 1.05 }),
    ]);
    await waitFor(() =>
      expect(player()?.state).toMatchObject({ voiceId: 'kokoro:bm_george', rate: 1.5, pace: 1.05 }),
    );
  }); // prettier-ignore

  it('restores only shared playback preferences and applies the server defaults to the player', async () => {
    const current = {
      ...preferences,
      defaultVoiceId: 'kokoro:bm_george',
      playbackRate: 1.5,
      pace: 1.2,
      exportFormat: 'wav',
      autoScroll: false,
    };
    let resolveDefaults!: (value: typeof preferences) => void;
    const reset = new Promise<typeof preferences>((resolve) => {
      resolveDefaults = resolve;
    });
    const { calls } = api({
      'GET /api/preferences': current,
      'POST /api/preferences/reset': () => reset,
    });
    const { user, player } = renderSettings('/settings#playback');
    const button = await screen.findByRole('button', { name: 'Restore playback defaults' });
    const rate = screen.getByLabelText('Playback speed');
    expect(rate).toHaveValue('1.5');
    await user.click(button);
    await user.click(screen.getByRole('button', { name: 'Restore playback' }));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Restore playback defaults?' })).toBeVisible();
    expect(rate).toBeDisabled();
    resolveDefaults({
      ...preferences,
      defaultVoiceId: current.defaultVoiceId,
      autoScroll: current.autoScroll,
    });
    expect(await screen.findByText('Playback defaults restored.')).toBeInTheDocument();
    expect(rate).toHaveValue('1');
    expect(rate).toBeEnabled();
    expect(
      calls.filter(({ method }) => method !== 'GET').map(({ path, body }) => [path, body]),
    ).toEqual([['/api/preferences/reset', '{"scope":"playback"}']]);
    expect(screen.getByLabelText('Follow along while listening')).not.toBeChecked();
    expect(player()?.state).toMatchObject({
      rate: 1,
      pace: 1,
    });
  });

  it('shows read and restore errors and lets the user retry loading playback preferences', async () => {
    let reads = 0;
    api({
      'GET /api/preferences': () => (++reads === 1 ? failure() : preferences),
      'POST /api/preferences/reset': failure(),
    });
    const { user } = renderSettings('/settings#playback');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Couldn’t load playback preferences',
    );
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await user.click(await screen.findByRole('button', { name: 'Restore playback defaults' }));
    await user.click(screen.getByRole('button', { name: 'Restore playback' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The server is restarting.');
  });

  it('lists no voices when they cannot be loaded', async () => {
    api({ 'GET /api/voices': failure() });
    renderSettings('/settings#playback');
    const playback = await screen.findByRole('region', { name: 'Playback' });
    expect(within(await within(playback).findByLabelText('Default voice')).queryAllByRole('option')).toEqual([]);
  }); // prettier-ignore
});

describe('Restore defaults', () => {
  it('requires confirmation and restores device appearance after the shared server save', async () => {
    let respond!: (value: typeof preferences) => void;
    const deferred = new Promise<typeof preferences>((resolve) => {
      respond = resolve;
    });
    let shared = { ...preferences, playbackRate: 1.5 };
    const { calls } = api({
      'GET /api/preferences': () => shared,
      'PUT /api/preferences': async () => {
        shared = await deferred;
        return shared;
      },
    });
    const { user } = renderSettings();
    const settings = screen.getByRole('region', { name: 'Appearance' });
    await user.click(within(settings).getByRole('radio', { name: 'Neutral Dark' }));
    await user.click(within(settings).getByText('Reading appearance'));
    await user.click(within(settings).getByRole('radio', { name: 'Large' }));
    const restore = screen.getByRole('button', { name: 'Restore defaults…' });
    await user.click(restore);
    let dialog = screen.getByRole('dialog', { name: 'Restore app and reading defaults?' });
    expect(dialog).toHaveTextContent(/connections and pairings stay in place/);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(calls.every(({ method }) => method === 'GET')).toBe(true);

    await user.click(restore);
    dialog = screen.getByRole('dialog', { name: 'Restore app and reading defaults?' });
    await user.click(within(dialog).getByRole('button', { name: 'Restore defaults' }));
    await user.keyboard('{Escape}');
    expect(dialog).toBeVisible();
    expect(document.documentElement).toHaveClass('dark');
    expect(readReadingText().size).toBe('large');
    respond(preferences);
    expect(
      await screen.findByText('Appearance and playback defaults restored.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(settings).getByRole('radio', { name: 'System' })).toBeChecked();
    expect(readReadingText()).toEqual(DEFAULT_READING_TEXT);
    await user.click(screen.getByRole('link', { name: 'Playback' }));
    expect(await screen.findByLabelText('Playback speed')).toHaveValue('1');
    expect(
      calls.filter(({ method }) => method !== 'GET').map(({ path, body }) => [path, body]),
    ).toEqual([['/api/preferences', '{}']]);
  });

  it('keeps appearance in place when the shared restore fails', async () => {
    api({ 'PUT /api/preferences': failure() });
    const { user } = renderSettings();
    await user.click(screen.getByRole('radio', { name: 'Neutral Dark' }));
    await user.click(screen.getByRole('button', { name: 'Restore defaults…' }));
    const dialog = screen.getByRole('dialog', { name: 'Restore app and reading defaults?' });
    await user.click(within(dialog).getByRole('button', { name: 'Restore defaults' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The server is restarting.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('radio', { name: 'Neutral Dark' })).toBeChecked();
  });
});

it('previews a custom theme and resets its colors independently', async () => {
  api();
  const { user } = renderSettings();
  const root = document.documentElement;
  await user.click(screen.getByRole('radio', { name: 'Custom' }));
  const base = screen.getByLabelText('Base palette');
  const accent = screen.getByLabelText('Accent color');
  await user.selectOptions(base, 'night');
  await user.selectOptions(accent, 'berry');
  fireEvent.change(base, { target: { value: 'unsupported' } });
  fireEvent.change(accent, { target: { value: 'unsupported' } });
  expect(root).toHaveAttribute('data-theme', 'custom');
  expect(root).toHaveAttribute('data-theme-base', 'night');
  expect(root).toHaveAttribute('data-theme-accent', 'berry');
  await user.click(screen.getByRole('button', { name: 'Reset custom theme' }));
  expect(root).toHaveAttribute('data-theme-base', 'paper');
  expect(root).toHaveAttribute('data-theme-accent', 'default');
  expect(screen.getByRole('radio', { name: 'Custom' })).toBeChecked();
});

it('previews and resets the Writing Desk independently of the reading layout and theme', async () => {
  api();
  const { user } = renderSettings();
  await user.click(screen.getByRole('radio', { name: 'Paper' }));
  await user.click(screen.getByText('Reading appearance'));
  await user.click(screen.getByText('Page and chapter layout'));
  await user.selectOptions(screen.getByLabelText('First-line indentation'), 'first-line');
  const reading = screen.getByLabelText('Reading text preview');
  expect(within(reading).getByText(/The keeper climbed/)).toHaveClass('indent-[1.5em]');

  await user.click(screen.getByText('Writing Desk appearance'));
  await user.selectOptions(screen.getByLabelText('Writing canvas'), 'plain');
  await user.selectOptions(screen.getByLabelText('Editor text size'), 'large');
  const writing = screen.getByLabelText('Writing canvas preview').parentElement;
  expect(writing).toHaveAttribute('data-writing-canvas', 'plain');
  expect(writing?.style.getPropertyValue('--writing-size')).toBe('1.2rem');
  await user.click(screen.getByRole('button', { name: 'Reset Writing Desk appearance' }));
  expect(writing).toHaveAttribute('data-writing-canvas', 'theme');
  expect(writing?.style.getPropertyValue('--writing-size')).toBe('1rem');
  expect(readReadingText().indent).toBe('first-line');
  expect(document.documentElement).toHaveAttribute('data-theme', 'paper');

  await user.click(screen.getByRole('button', { name: 'Reset reading appearance' }));
  expect(readReadingText()).toEqual(DEFAULT_READING_TEXT);
});

describe('System sections', () => {
  it('keeps audio import and recovery on their own settings pages', async () => {
    const { calls } = api({
      'GET /api/media': [],
      'GET /api/recovery': [],
    });
    const { user, router } = renderSettings('/settings#storage');
    const nav = within(screen.getByRole('navigation', { name: 'Settings sections' }));
    const storage = screen.getByRole('group', { name: 'Storage settings' });
    expect(storage).toBeVisible();
    expect(
      calls.some((call) => call.path === '/api/media' || call.path.startsWith('/api/recovery')),
    ).toBe(false);
    await user.click(nav.getByRole('link', { name: 'Music & sound effects' }));
    expect(router.state.location.hash).toBe('#music-effects');
    expect(screen.getByRole('group', { name: 'Music & sound effects settings' })).toHaveFocus();
    expect(storage).not.toBeVisible();
    expect(calls.some((call) => call.path === '/api/media')).toBe(true);
    await user.click(nav.getByRole('link', { name: 'Backup & recovery' }));
    expect(router.state.location.hash).toBe('#backup-recovery');
    expect(screen.getByRole('group', { name: 'Backup & recovery settings' })).toHaveFocus();
    expect(await screen.findByText(/Create database checkpoint/)).toBeVisible();
  });

  it('explains that paired devices manage audio on the host', async () => {
    const local = vi.spyOn(lan, 'onThisComputer').mockReturnValue(false);
    try {
      const { calls } = api();
      renderSettings('/settings#music-effects');
      expect(
        await screen.findByText('Import and manage audio on the computer running TTSNative.'),
      ).toBeVisible();
      expect(calls.some((call) => call.path === '/api/media')).toBe(false);
    } finally {
      local.mockRestore();
    }
  });

  it('opens a deep-linked category, then tracks back and forward with focus', async () => {
    api();
    const { user, router } = renderSettings('/settings#storage');
    const nav = within(screen.getByRole('navigation', { name: 'Settings sections' }));
    const library = within(nav.getByRole('list', { name: 'Library & storage' }));
    const system = within(nav.getByRole('list', { name: 'System' }));
    expect(nav.getByRole('heading', { level: 2, name: 'Preferences' })).toBeVisible();
    expect(library.getByRole('link', { name: 'Storage' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('group', { name: 'Storage settings' })).toHaveFocus();
    expect(screen.queryByRole('region', { name: 'Appearance' })).not.toBeInTheDocument();

    const about = system.getByRole('link', { name: 'About' });
    about.focus();
    await user.keyboard('{Enter}');
    expect(router.state.location.hash).toBe('#about');
    expect(about).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('group', { name: 'About settings' })).toHaveFocus();
    expect(screen.queryByRole('region', { name: 'Storage' })).not.toBeInTheDocument();
    await act(async () => router.navigate(-1));
    expect(screen.getByRole('region', { name: 'Storage' })).toBeVisible();
    await act(async () => router.navigate(1));
    expect(screen.getByRole('region', { name: 'About & diagnostics' })).toBeVisible();
  });

  it('uses the chooser and keeps an unfinished form when changing categories', async () => {
    api();
    const { user, router } = renderSettings('/settings?from=reader#old');
    const select = screen.getByLabelText('Settings section');
    expect([...select.querySelectorAll('optgroup')].map((group) => group.label)).toEqual([
      'Preferences',
      'Library & storage',
      'Connections',
      'System',
    ]);
    expect(select).toHaveValue('appearance');
    await user.selectOptions(select, 'audiobookshelf');
    expect(router.state.location).toMatchObject({
      hash: '#audiobookshelf',
      search: '?from=reader',
    });
    await user.type(await screen.findByLabelText('Server address'), 'https://shelf.example.test');
    await user.selectOptions(select, 'pronunciation');
    expect(screen.getByLabelText('Server address')).not.toBeVisible();
    await user.selectOptions(select, 'audiobookshelf');
    expect(screen.getByLabelText('Server address')).toHaveValue('https://shelf.example.test');
  });

  it('warns about network access and describes a system without a GPU', async () => {
    api();
    const { user } = renderSettings('/settings#privacy');
    expect(await screen.findByText('Network access is on')).toBeInTheDocument();
    expect(screen.getByText('LAN mode is on')).toBeInTheDocument();
    expect(diagnosticsReport(system, '2.0.0')).toContain('Network exposed: yes, LAN mode: on');
    await user.click(screen.getByRole('link', { name: 'About' }));
    const about = await screen.findByRole('region', { name: 'About & diagnostics' });
    expect(within(about).getByText('None detected (CPU mode)')).toBeInTheDocument();
    expect(within(about).getByText('Python 3.12.10')).toBeInTheDocument();
    expect(diagnosticsReport(system, '2.0.0')).toContain('GPUs: none detected');
  });

  it('lists GPUs, copies diagnostics and reports a failed copy', async () => {
    const build = '2.6.0-dev.7+writing-desk.abc123';
    vi.stubGlobal('__APP_VERSION__', build);
    api({
      'GET /api/system': {
        ...system,
        gpus: [{ vendor: 'NVIDIA', name: 'RTX 4070', memoryMb: 12288 }],
      },
    });
    const { user } = renderSettings('/settings#about');
    const copy = await screen.findByRole('button', { name: 'Copy diagnostics' });
    expect(screen.getByText(build)).toBeInTheDocument();
    expect(screen.getByText(system.version)).toBeInTheDocument();
    expect(screen.getByText('RTX 4070')).toBeInTheDocument();
    await user.click(copy);
    expect(await screen.findByText('Diagnostics copied')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toContain('GPUs: NVIDIA RTX 4070');
    expect(screen.queryByRole('textbox', { name: 'Diagnostics' })).not.toBeInTheDocument();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('denied'));
    await user.click(copy);
    expect(await screen.findByRole('alert')).toHaveTextContent('Copy failed');
    // The details stay reachable: shown to select and copy by hand.
    const shown = await screen.findByRole('textbox', { name: 'Diagnostics' });
    expect(shown).toHaveValue(await navigator.clipboard.readText());
    await user.click(copy);
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Diagnostics' })).not.toBeInTheDocument(),
    );
  });

  it('shows the diagnostics to copy by hand where the browser has no clipboard (a phone)', async () => {
    const local = vi.spyOn(lan, 'onThisComputer').mockReturnValue(false);
    const { calls } = api();
    const { user } = renderSettings('/settings#about');
    const copy = await screen.findByRole('button', { name: 'Copy diagnostics' });
    const clipboard = Object.getOwnPropertyDescriptor(Navigator.prototype, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    try {
      await user.click(copy);
      expect(await screen.findByRole('alert')).toHaveTextContent('Copy failed');
      const shown = await screen.findByRole('textbox', { name: 'Diagnostics' });
      expect((shown as HTMLTextAreaElement).value).toContain('GPUs:');
      expect(screen.queryByRole('button', { name: 'View activity log' })).not.toBeInTheDocument();
      expect(calls.some((call) => call.path === '/api/jobs')).toBe(false);
      shown.focus();
      expect((shown as HTMLTextAreaElement).selectionEnd).toBe(
        (shown as HTMLTextAreaElement).value.length,
      );
    } finally {
      local.mockRestore();
      Reflect.deleteProperty(navigator, 'clipboard');
      if (clipboard) Object.defineProperty(Navigator.prototype, 'clipboard', clipboard);
    }
  });

  it('names the update check in the privacy summary of the desktop app', async () => {
    api();
    (window as { __TTSNATIVE_DESKTOP__?: boolean }).__TTSNATIVE_DESKTOP__ = true;
    try {
      renderSettings('/settings#privacy');
      const privacy = await screen.findByRole('region', { name: 'Privacy' });
      expect(privacy).toHaveTextContent('a check for new TTSNative versions on GitHub');
    } finally {
      delete (window as { __TTSNATIVE_DESKTOP__?: boolean }).__TTSNATIVE_DESKTOP__;
    }
  });

  it('shows placeholders and errors while the server is unavailable', async () => {
    api({ 'GET /api/system': failure(), 'GET /api/engines': failure() });
    vi.stubGlobal('__APP_VERSION__', undefined);
    const { user } = renderSettings('/settings#engines');
    const engines = await screen.findByRole('region', { name: 'Engines & models' });
    expect(await within(engines).findByRole('alert')).toHaveTextContent(
      'The server is restarting.',
    );
    await user.click(screen.getByRole('link', { name: 'About' }));
    const about = await screen.findByRole('region', { name: 'About & diagnostics' });
    expect(within(about).getByText('dev')).toBeInTheDocument();
    expect(
      within(about).queryByRole('button', { name: 'Copy diagnostics' }),
    ).not.toBeInTheDocument();
  });
});

it('sets the window’s sentence repetitions and clears them from playback defaults', async () => {
  api({ 'PUT /api/preferences': preferences });
  const { user } = renderSettings('/settings#playback');
  const repeat = await screen.findByLabelText('Play each sentence');
  expect(repeat).toHaveValue('1');
  await user.selectOptions(repeat, '3');
  fireEvent.change(repeat, { target: { value: '6' } });
  expect(repeat).toHaveValue('3');
  await user.click(screen.getByRole('button', { name: 'Restore playback defaults' }));
  await user.click(screen.getByRole('button', { name: 'Restore playback' }));
  expect(await screen.findByText('Playback defaults restored.')).toBeInTheDocument();
  expect(repeat).toHaveValue('1');
});
