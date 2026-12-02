// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify offline Help and the device’s walkthrough.
 * Scope: Article search and internal links, persisted progress, graceful fallback and live targets.
 * Does NOT belong: Browser accessibility and the real app’s controls.
 */
import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { renderWithApp } from '@/test/render';
import { GUIDE_TARGETS, HELP_ARTICLES, helpArticlePath, searchHelpArticles } from './articles';
import { GuideSpotlight } from './GuideSpotlight';
import HelpPage from './HelpPage';
import { WalkthroughCard } from './WalkthroughCard';
import { LESSONS, useWalkthrough, WalkthroughProvider } from './WalkthroughProvider';

function renderHelp(route = '/help') {
  return renderWithApp(
    <WalkthroughProvider>
      <HelpPage />
    </WalkthroughProvider>,
    {
      path: '/help/:articleId?',
      route,
    },
  );
}

function renderTour(route = '/library') {
  return renderWithApp(
    <WalkthroughProvider>
      <WalkthroughCard />
    </WalkthroughProvider>,
    {
      path: '/:page',
      route,
    },
  );
}

describe('Help & Tutorials', () => {
  it('resolves every article, related lesson and target', () => {
    const ids = new Set(HELP_ARTICLES.map(({ id }) => id));
    expect(ids.size).toBe(HELP_ARTICLES.length);
    for (const article of HELP_ARTICLES) {
      expect(helpArticlePath(article.id)).toBe('/help/' + article.id);
      expect(Object.hasOwn(GUIDE_TARGETS, article.target)).toBe(true);
      expect(article.troubleshooting.length).toBeGreaterThan(0);
      for (const related of article.related) expect(ids.has(related)).toBe(true);
    }
    for (const { article } of LESSONS) {
      if (article) expect(ids.has(article)).toBe(true);
    }
    expect(searchHelpArticles('  ')).toEqual(HELP_ARTICLES);
    expect(searchHelpArticles('OCR')[0]?.id).toBe('scanned-pdfs');
    expect(searchHelpArticles('mispronounce phonetic')[0]?.id).toBe('pronunciations');
  });

  it('searches Help, opens a guide and retains the search when returning', async () => {
    renderHelp();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Search help'), 'dialogue tags');
    await user.click(
      screen.getByRole('link', { name: /Dialogue tags and custom speaker phrases/ }),
    );
    expect(
      screen.getByRole('heading', { name: 'Dialogue tags and custom speaker phrases' }),
    ).toBeVisible();
    expect(screen.getByRole('region', { name: 'Example' })).toHaveTextContent('confides softly');
    const demo = screen.getByRole('region', { name: 'Feature demonstration' });
    expect(demo.querySelector('video')).toHaveAttribute('controls');
    expect(demo.querySelector('source')).toHaveAttribute('src', '/tutorials/dialogue-tags.mp4');
    expect(demo.querySelector('track')).toHaveAttribute('src', '/tutorials/dialogue-tags.vtt');
    await user.click(within(demo).getByText('Transcript and screenshot'));
    expect(within(demo).getByRole('img', { name: /identifies Mira/ })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Troubleshooting' })).toHaveTextContent(
      'next to a quote',
    );
    expect(
      within(screen.getByRole('region', { name: 'Related guides' })).getByRole('link', {
        name: 'Assign voices to characters',
      }),
    ).toHaveAttribute('href', '/help/character-casting');
    expect(screen.getByRole('link', { name: 'Show me in the app' })).toHaveAttribute(
      'href',
      '/settings?guide=dialogue#dialogue',
    );
    await user.click(screen.getByRole('link', { name: 'All guides' }));
    const search = screen.getByLabelText('Search help');
    expect(search).toHaveValue('dialogue tags');
    await user.clear(search);
    await user.type(search, 'outofscope');
    expect(screen.getByText('No guides match this search.')).toBeVisible();
  });

  it('announces one result for a specific search term', () => {
    renderHelp('/help?q=Tesseract');
    expect(screen.getByRole('status')).toHaveTextContent('1 guide');
    expect(screen.getByRole('link', { name: /Recognize and review a scanned PDF/ })).toBeVisible();
  });

  it('handles missing and example-free articles by direct link', () => {
    const first = renderHelp('/help/absent-guide');
    expect(screen.getByRole('heading', { name: 'Guide not found' })).toBeVisible();
    first.unmount();
    renderHelp('/help/scanned-pdfs');
    expect(
      screen.getByRole('heading', { name: 'Recognize and review a scanned PDF' }),
    ).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Example' })).not.toBeInTheDocument();
  });
});
describe('Getting started', () => {
  it('shows on the first Library visit, saves progress, and lets users skip without blocking work', async () => {
    const user = userEvent.setup();
    const other = renderTour('/settings');
    expect(screen.queryByRole('region', { name: 'Getting started' })).not.toBeInTheDocument();
    other.unmount();
    const first = renderTour();
    expect(screen.getByRole('heading', { name: 'Welcome to TTSNative' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Add a document' })).toBeVisible();
    first.unmount();
    const resumed = renderTour();
    expect(screen.getByRole('heading', { name: 'Add a document' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Welcome to TTSNative' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('region', { name: 'Getting started' })).not.toBeInTheDocument();
    resumed.unmount();
    renderTour();
    expect(screen.queryByRole('region', { name: 'Getting started' })).not.toBeInTheDocument();
  });

  it('finishes the tour and can restart it from Help', async () => {
    const user = userEvent.setup();
    const tour = renderTour();
    for (const lesson of LESSONS.slice(1)) {
      await user.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByRole('heading', { name: lesson.title })).toBeVisible();
    }
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    expect(screen.queryByRole('region', { name: 'Getting started' })).not.toBeInTheDocument();
    tour.unmount();
    const help = renderHelp();
    await user.click(screen.getByRole('link', { name: 'Restart walkthrough' }));
    expect(help.router.state.location.pathname).toBe('/library');
    help.unmount();
    renderTour();
    expect(screen.getByRole('heading', { name: 'Welcome to TTSNative' })).toBeVisible();
  });

  it.each([
    { version: 999, lessonId: 'welcome', status: 'completed' },
    { version: 1, lessonId: 'missing', status: 'active' },
    { version: 1, lessonId: 'welcome', status: 'other' },
  ])('ignores stale or malformed stored progress %j', (saved) => {
    localStorage.setItem('ttsnative.walkthrough', JSON.stringify(saved));
    renderTour();
    expect(screen.getByRole('heading', { name: 'Welcome to TTSNative' })).toBeVisible();
  });
});

describe('Live guides', () => {
  it('marks an actual control and clears only its own URL parameter', async () => {
    const user = userEvent.setup();
    const app = renderWithApp(
      <main id="main">
        <GuideSpotlight />
        <fieldset aria-label="Dialogue recognition settings" />
      </main>,
      {
        path: '/settings',
        route: '/settings?guide=dialogue&tag=asks#dialogue',
      },
    );
    const control = screen.getByRole('group', { name: 'Dialogue recognition settings' });
    await waitFor(() => expect(control).toHaveAttribute('data-help-highlight', 'true'));
    await user.click(screen.getByRole('button', { name: 'Close guide' }));
    expect(control).not.toHaveAttribute('data-help-highlight');
    expect(app.router.state.location.search).toBe('?tag=asks');
    expect(app.router.state.location.hash).toBe('#dialogue');
  });

  it.each(['/settings?guide=unknown#dialogue', '/settings?guide=dialogue#playback'])(
    'ignores invalid guide links %s',
    (route) => {
      renderWithApp(
        <main id="main">
          <GuideSpotlight />
        </main>,
        { path: '/settings', route },
      );
      expect(screen.queryByRole('region', { name: 'In-app guide' })).not.toBeInTheDocument();
    },
  );
});

it('keeps a started tour visible on its guide pages and skips unavailable lesson positions', async () => {
  function PreviousLesson() {
    const { go } = useWalkthrough();
    return <button onClick={() => go(-1)}>Try previous lesson</button>;
  }
  const user = userEvent.setup();
  const app = renderWithApp(
    <WalkthroughProvider>
      <WalkthroughCard />
      <PreviousLesson />
    </WalkthroughProvider>,
    { path: '/:page', route: '/library' },
  );
  await user.click(screen.getByRole('button', { name: 'Try previous lesson' }));
  expect(screen.getByRole('heading', { name: 'Welcome to TTSNative' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await act(async () => {
    await app.router.navigate('/voices');
  });
  expect(screen.getByRole('heading', { name: 'Add a document' })).toBeVisible();
  await act(async () => {
    await app.router.navigate('/help');
  });
  expect(screen.queryByRole('region', { name: 'Getting started' })).not.toBeInTheDocument();
});

it('reports a missing walkthrough provider at the integration boundary', () => {
  expect(() => renderHook(useWalkthrough)).toThrow('WalkthroughProvider is missing');
});

it('resolves live controls that mount after the route loads', async () => {
  function LaterControl() {
    const [show, setShow] = useState(false);
    return (
      <main id="main">
        <GuideSpotlight />
        <button onClick={() => setShow(true)}>Load controls</button>
        {show && <button>Upload documents</button>}
      </main>
    );
  }
  const user = userEvent.setup();
  renderWithApp(<LaterControl />, { path: '/library', route: '/library?guide=uploads' });
  await user.click(screen.getByRole('button', { name: 'Load controls' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Upload documents' })).toHaveAttribute(
      'data-help-highlight',
      'true',
    ),
  );
});

it('can leave a guide while its target is still loading or unavailable', async () => {
  const user = userEvent.setup();
  const opts = { path: '/voices', route: '/voices?guide=voices' };
  const unloaded = renderWithApp(
    <main id="main">
      <GuideSpotlight />
    </main>,
    opts,
  );
  await user.click(screen.getByRole('button', { name: 'Close guide' }));
  expect(screen.queryByRole('region', { name: 'In-app guide' })).not.toBeInTheDocument();
  unloaded.unmount();
  renderWithApp(<GuideSpotlight />, opts);
  expect(screen.getByRole('region', { name: 'In-app guide' })).toBeVisible();
});
