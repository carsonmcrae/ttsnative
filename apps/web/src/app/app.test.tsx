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

  it('moves between the main sections from the navigation', async () => {
    mockApi({
      'GET /api/engines': [kokoro()],
      'GET /api/preferences': preferences,
      'GET /api/voices': [voice()],
      'GET /api/voice-profiles': [],
      'GET /api/system': () => json({ error: { code: 'starting', message: 'Starting.' } }, 503),
      'GET /api/documents': [],
      'GET /api/library/works': [],
      'GET /api/library/works/settings': {
        enabled: true,
        bundled: true,
        downloadedCount: 0,
        downloadedBytes: 0,
      },
      'GET /api/exports': [],
      'GET /api/integrations/audiobookshelf': { configured: false, hasKey: false },
    });
    window.history.pushState({}, '', '/');
    const user = userEvent.setup();
    render(<App />);
    const [nav, tabs] = await screen.findAllByRole('navigation', { name: 'Main' });
    expect(
      within(tabs as HTMLElement)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Library', 'TTS', 'Voices', 'Studio', 'Exports', 'Settings', 'Help']);
    const documents = within(nav as HTMLElement).getByRole('region', { name: 'Documents' });
    expect(
      within(documents)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Library', 'Simple TTS', 'Exports']);
    const simpleTab = within(tabs as HTMLElement).getByRole('link', { name: 'TTS' });
    expect(simpleTab).toHaveAttribute('title', 'Simple TTS');
    await user.click(simpleTab);
    expect(await screen.findByRole('heading', { level: 1, name: 'Simple TTS' })).toBeVisible();
    expect(simpleTab).toHaveAttribute('aria-current', 'page');
    expect(window.location.pathname).toBe('/simple-tts');
    // Source comments must never reach the page (the shell's layout note once did).
    expect(document.body).not.toHaveTextContent(/overflow-clip|\/\/ /);
    const go = async (link: string, heading: string) => {
      await user.click(within(nav as HTMLElement).getByRole('link', { name: link }));
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    };
    await go('Voices', 'Voices');
    await go('Voice Studio', 'Voice Studio');
    await go('Exports', 'Exports');
    await go('Settings', 'Settings');
    await go('Library', 'Library');
    // The included books are a tab of the library, not a section of their own.
    await user.click(await screen.findByRole('link', { name: 'Explore included books' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Explore' })).toBeInTheDocument();
    await go('Library', 'Library');
    // The sidebar shows the version this copy runs and leads to About.
    const version = screen.getByRole('link', { name: 'Version test' });
    expect(version).toHaveAttribute('href', '/settings#about');
    await user.click(version);
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  });
});
