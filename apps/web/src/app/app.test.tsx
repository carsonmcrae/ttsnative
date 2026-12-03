// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Tests for the application root: lazy routes and the shell's engine status.
 * Scope: Opening a document by URL through the real router (lazy page with a loading state), moving
 *   between the main sections with the navigation (including the phone tab bar), the
 *   sidebar status while the default voices are installing, and the sidebar's version link.
 * Does NOT belong: Page behaviour (feature tests) or the not-found/offline cases (flows.test.tsx).
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
// Navigation assertions exercise the real routes without timing their Vite module transforms.
import '@/features/exports/ExportsPage';
import '@/features/explore/ExplorePage';
import '@/features/library/LibraryPage';
import '@/features/manuscripts/ManuscriptsPage';
import '@/features/reader/ReaderPage';
import '@/features/settings/SettingsPage';
import '@/features/simple-tts/SimpleTtsPage';
import '@/features/studio/VoiceStudioPage';
import '@/features/voices/VoiceLibraryPage';
import { desktop } from '@/lib/desktop';
import {
  documentDetail,
  json,
  kokoro,
  mockApi,
  preferences,
  readerRoutes,
  voice,
} from '@/test/render';
import { App } from './App';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
  localStorage.removeItem('ttsnative.sidebar.collapsed');
});

async function renderNavigation(path = '/library') {
  mockApi({
    'GET /api/engines': [kokoro()],
    'GET /api/preferences': preferences,
    'GET /api/voices': [voice()],
    'GET /api/voice-profiles': [],
    'GET /api/system': () => json({ error: { code: 'starting', message: 'Starting.' } }, 503),
    'GET /api/documents': [],
    'GET /api/manuscripts': [],
    'GET /api/library/works': [],
    'GET /api/library/works/settings': {
      enabled: true,
      bundled: true,
      bundledCount: 1,
      bundledBytes: 1024,
      downloadedCount: 0,
      downloadedBytes: 0,
      libraryCount: 0,
      libraryBytes: 0,
    },
    'GET /api/exports': [],
    'GET /api/integrations/audiobookshelf': { configured: false, hasKey: false },
  });
  window.history.pushState({}, '', path);
  const user = userEvent.setup();
  render(<App />);
  const [sidebar, tabs] = await screen.findAllByRole('navigation', { name: 'Main' });
  return { user, nav: within(sidebar as HTMLElement), tabs: within(tabs as HTMLElement) };
}

describe('App', () => {
  it('mounts the title bar inside the native window', async () => {
    mockApi({
      'GET /api/engines': [kokoro()],
      'GET /api/preferences': preferences,
      'GET /api/documents': [],
    });
    vi.stubGlobal('__TTSNATIVE_DESKTOP__', true);
    vi.spyOn(desktop, 'info').mockResolvedValue({
      version: '2.3.0',
      channel: 'stable',
      updates: 'store',
      dataDir: 'data',
      logDir: 'logs',
      autoCheck: false,
      lastCheckedAt: null,
    });
    window.history.pushState({}, '', '/library');
    render(<App />);
    expect(await screen.findByRole('navigation', { name: 'Page history' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Close window' })).toBeVisible();
  });

  it('can collapse the sidebar and retains each named link and the version', async () => {
    mockApi({
      'GET /api/engines': [kokoro()],
      'GET /api/preferences': preferences,
      'GET /api/documents': [],
    });
    window.history.pushState({}, '', '/library');
    const user = userEvent.setup();
    render(<App />);
    const sidebar = screen.getByRole('complementary');
    const collapse = within(sidebar).getByRole('button', { name: 'Collapse sidebar' });
    const website = within(sidebar).getByRole('link', { name: 'Open TTSNative website' });
    expect(website).toHaveAttribute('href', 'https://ttsnative.com/');
    expect(website).toHaveAttribute('target', '_blank');
    expect(collapse).toHaveAttribute('aria-expanded', 'true');
    await user.click(collapse);
    const expand = within(sidebar).getByRole('button', { name: 'Expand sidebar' });
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    expect(expand).toHaveFocus();
    expect(within(sidebar).getByRole('link', { name: 'Exports' })).toHaveAttribute(
      'href',
      '/exports',
    );
    expect(within(sidebar).getByRole('link', { name: 'Simple TTS' })).toHaveAttribute(
      'href',
      '/simple-tts',
    );
    expect(within(sidebar).getByRole('link', { name: 'Version test' })).toBeInTheDocument();
    expect(website).toBeInTheDocument();
    expect(localStorage.getItem('ttsnative.sidebar.collapsed')).toBe('true');
    await user.click(expand);
    expect(collapse).toHaveAttribute('aria-expanded', 'true');
  });

  it.each([false, true])(
    'opens All documents from the logo with collapsed=%s',
    async (collapsed) => {
      localStorage.setItem('ttsnative.sidebar.collapsed', String(collapsed));
      mockApi({
        'GET /api/engines': [kokoro()],
        'GET /api/preferences': preferences,
        'GET /api/documents': [documentDetail()],
      });
      window.history.pushState({}, '', '/library?view=favorites');
      const user = userEvent.setup();
      render(<App />);
      expect(await screen.findByRole('heading', { level: 2, name: 'Favorites' })).toBeVisible();
      const home = screen.getByRole('link', { name: 'TTSNative Home' });
      await user.click(home);
      expect(await screen.findByRole('heading', { level: 2, name: 'All documents' })).toBeVisible();
      expect(window.location.search).toBe('');
    },
  );

  it('opens global search from the shell and follows its Help result', async () => {
    mockApi({
      'GET /api/engines': [kokoro()],
      'GET /api/preferences': preferences,
      'GET /api/documents': [],
      'GET /api/discovery/search': { hits: [], partial: false },
    });
    window.history.pushState({}, '', '/library');
    const user = userEvent.setup();
    render(<App />);
    const sidebar = screen.getByRole('complementary');
    await user.click(within(sidebar).getByRole('button', { name: 'Search TTSNative' }));
    const dialog = screen.getByRole('dialog', { name: 'Search TTSNative' });
    await user.type(within(dialog).getByRole('combobox'), 'dialogue tags');
    await user.click(
      within(dialog).getByRole('option', { name: 'Dialogue tags and custom speaker phrases' }),
    );
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Dialogue tags and custom speaker phrases',
      }),
    ).toBeVisible();
    expect(window.location.pathname).toBe('/help/dialogue-tags');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['/desktop-open', 'This document couldn’t be opened'],
    ['/share-target?reason=pair', 'This shared document couldn’t be imported'],
  ])('loads the document entry page at %s', async (path, heading) => {
    mockApi({
      'GET /api/engines': [kokoro()],
      'GET /api/preferences': preferences,
    });
    window.history.pushState({}, '', path);
    render(<App />);
    expect(await screen.findByRole('heading', { name: heading })).toBeVisible();
  });

  it('opens a document from its URL and reports voices that are still installing', async () => {
    const doc = documentDetail();
    mockApi({
      'GET /api/engines': [kokoro({ status: 'installing' })],
      'GET /api/preferences': preferences,
      'GET /api/voices': [voice()],
      'PUT /api/documents/': {},
      ...readerRoutes(doc),
    });
    window.history.pushState({}, '', `/read/${doc.id}`);
    render(<App />);
    expect(screen.getByRole('status', { name: 'Loading page' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'The Lighthouse' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Installing voices…')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Studio' })).toHaveLength(1);
  });

  it('opens the Writing desk through the Library navigation', async () => {
    const { nav, user } = await renderNavigation();
    await user.click(nav.getByRole('link', { name: 'Writing desk' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Writing desk' })).toBeVisible();
    expect(window.location.pathname).toBe('/write');
  });

  it('tells the listener when the voice model needs repair', async () => {
    mockApi({
      'GET /api/engines': [kokoro({ status: 'needs_repair' })],
      'GET /api/preferences': preferences,
      'GET /api/voices': [voice()],
      'GET /api/documents': [],
    });
    window.history.pushState({}, '', '/library');
    render(<App />);
    expect(await screen.findByText('Voices need repair')).toBeInTheDocument();
  });

  it('shows the main navigation and opens Simple TTS from its phone tab', async () => {
    const { nav, tabs, user } = await renderNavigation('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Library' })).toBeInTheDocument();
    expect(tabs.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Library',
      'TTS',
      'Voices',
      'Studio',
      'Exports',
      'Settings',
      'Help',
    ]);
    const documents = nav.getByRole('region', { name: 'Documents' });
    expect(
      within(documents)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Library', 'Writing desk', 'Simple TTS', 'Exports']);
    const simpleTab = tabs.getByRole('link', { name: 'TTS' });
    expect(simpleTab).toHaveAttribute('title', 'Simple TTS');
    await user.click(simpleTab);
    expect(await screen.findByRole('heading', { level: 1, name: 'Simple TTS' })).toBeVisible();
    expect(simpleTab).toHaveAttribute('aria-current', 'page');
    expect(window.location.pathname).toBe('/simple-tts');
    // Source comments must never reach the page (the shell's layout note once did).
    expect(document.body).not.toHaveTextContent(/overflow-clip|\/\/ /);
  });

  it.each(['Voices', 'Voice Studio', 'Exports', 'Settings'])(
    'opens %s from the sidebar',
    async (title) => {
      const { nav, user } = await renderNavigation();
      await user.click(nav.getByRole('link', { name: title }));
      expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    },
  );

  it('opens included books inside Library and returns from the sidebar', async () => {
    const { nav, user } = await renderNavigation();
    await user.click(await screen.findByRole('link', { name: 'Explore included books' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Explore' })).toBeInTheDocument();
    await user.click(nav.getByRole('link', { name: 'Library' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Library' })).toBeInTheDocument();
  });

  it('links the displayed version to About', async () => {
    const { user } = await renderNavigation();
    const version = screen.getByRole('link', { name: 'Version test' });
    expect(version).toHaveAttribute('href', '/settings#about');
    await user.click(version);
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  });
});
