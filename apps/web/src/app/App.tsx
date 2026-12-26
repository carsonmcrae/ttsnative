// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Root component: providers and routes.
 * Scope: QueryClient defaults, toast, player and sound-effects providers, the route table
 *   (lazy-loaded pages; the LAN pairing page sits outside the app shell) and the not-found page.
 *   Applies the saved theme. Sends a phone or tablet that isn't paired (LAN mode) to /pair,
 *   remembering where it was. A page that fails shows PageError inside the shell.
 * Does NOT belong: Page implementations.
 */
import { ActionFeedback } from './ActionFeedback';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { reportError } from '@/lib/errorReports';
import { Compass } from 'lucide-react';
import type { ReactNode } from 'react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { createBrowserRouter, Link, Navigate, RouterProvider } from 'react-router';
import { ApiError } from '@/api/client';
import { onDeviceNotPaired } from '@/api/connection';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState, StatusRegion } from '@/components/ui/Feedback';
import { Spinner } from '@/components/ui/Spinner';
import { ToastProvider } from '@/components/ui/Toast';
import { PlayerProvider } from '@/features/player/PlayerProvider';
import { SfxProvider } from '@/features/sfx/SfxProvider';
import { useTheme } from '@/lib/theme';
import { useContrast } from '@/lib/contrast';
import { useBackgroundDesign } from '@/lib/backgroundDesign';
import { AppShell } from './AppShell';
import { InterfaceSoundEvents } from './InterfaceSoundEvents';
import { PageError } from './PageError';

const LibraryPage = lazy(() => import('@/features/library/LibraryPage'));
const SimpleTtsPage = lazy(() => import('@/features/simple-tts/SimpleTtsPage'));
const ManuscriptsPage = lazy(() => import('@/features/manuscripts/ManuscriptsPage'));
const ExplorePage = lazy(() => import('@/features/explore/ExplorePage'));
const ReaderPage = lazy(() => import('@/features/reader/ReaderPage'));
const VoiceLibraryPage = lazy(() => import('@/features/voices/VoiceLibraryPage'));
const VoiceStudioPage = lazy(() => import('@/features/studio/VoiceStudioPage'));
const ExportsPage = lazy(() => import('@/features/exports/ExportsPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const HelpPage = lazy(() => import('@/features/help/HelpPage'));
const PairPage = lazy(() => import('@/features/lan/PairPage'));
const AgentReadPage = lazy(() => import('@/features/agent/AgentReadPage'));
const OpenDocumentPage = lazy(() => import('@/features/library/OpenDocumentPage'));
const ShareTargetPage = lazy(() => import('@/features/library/ShareTargetPage'));

function Page({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense
      fallback={
        <StatusRegion
          label="Loading page"
          className="flex h-full items-center justify-center text-muted"
        >
          <Spinner size={24} />
        </StatusRegion>
      }
    >
      {children}
    </Suspense>
  );
}

function NotFound() {
  return (
    <EmptyState
      icon={<Compass size={26} />}
      title="This page doesn't exist"
      actions={
        <Link to="/library" className={buttonClasses('primary')}>
          Go to your library
        </Link>
      }
    >
      The link may be out of date, or the document was deleted.
    </EmptyState>
  );
}

function createRouter() {
  return createBrowserRouter([
    {
      path: 'pair',
      errorElement: <PageError />,
      element: (
        <Page>
          <PairPage />
        </Page>
      ),
    },
    {
      element: <AppShell />,
      children: [
        {
          errorElement: <PageError />,
          children: [
            { index: true, element: <Navigate to="/library" replace /> },
            {
              path: 'desktop-open',
              element: (
                <Page>
                  <OpenDocumentPage />
                </Page>
              ),
            },
            {
              path: 'share-target',
              element: (
                <Page>
                  <ShareTargetPage />
                </Page>
              ),
            },
            {
              path: 'agent-read',
              element: (
                <Page>
                  <AgentReadPage />
                </Page>
              ),
            },
            {
              path: 'library',
              element: (
                <Page>
                  <LibraryPage />
                </Page>
              ),
            },
            {
              path: 'write/:manuscriptId?',
              element: (
                <Page>
                  <ManuscriptsPage />
                </Page>
              ),
            },
            {
              path: 'simple-tts',
              element: (
                <Page>
                  <SimpleTtsPage />
                </Page>
              ),
            },
            {
              path: 'explore',
              element: (
                <Page>
                  <ExplorePage />
                </Page>
              ),
            },
            {
              path: 'read/:documentId',
              element: (
                <Page>
                  <ReaderPage />
                </Page>
              ),
            },
            {
              path: 'voices',
              element: (
                <Page>
                  <VoiceLibraryPage />
                </Page>
              ),
            },
            {
              path: 'studio',
              element: (
                <Page>
                  <VoiceStudioPage />
                </Page>
              ),
            },
            {
              path: 'exports',
              element: (
                <Page>
                  <ExportsPage />
                </Page>
              ),
            },
            {
              path: 'settings',
              element: (
                <Page>
                  <SettingsPage />
                </Page>
              ),
            },
            {
              path: 'help/:articleId?',
              element: (
                <Page>
                  <HelpPage />
                </Page>
              ),
            },
            { path: '*', element: <NotFound /> },
          ],
        },
      ],
    },
  ]);
}

type AppRouter = ReturnType<typeof createRouter>;

/** A refused request means this device must pair first: go there once, replacing this entry. */
function useSendUnpairedToPairing(router: AppRouter) {
  useEffect(() => {
    onDeviceNotPaired(() => {
      const { pathname, search, hash } = router.state.location;
      if (pathname === '/pair') return;
      const from = `${pathname}${search}${hash}`;
      void router.navigate('/pair', { replace: true, state: { from } });
    });
    return () => onDeviceNotPaired(null);
  }, [router]);
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        reportError(error, 'query');
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        reportError(error, 'mutation');
      },
    }),
    defaultOptions: {
      queries: {
        // The API is local: losing internet access must not pause requests to this computer.
        networkMode: 'always',
        retry: (count, error) =>
          count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
        refetchOnWindowFocus: false,
      },
      mutations: { networkMode: 'always' },
    },
  });
}

function Providers({ client, children }: Readonly<{ client: QueryClient; children: ReactNode }>) {
  useTheme();
  useContrast();
  useBackgroundDesign();
  return (
    <QueryClientProvider client={client}>
      <InterfaceSoundEvents />
      <ActionFeedback />
      <ToastProvider>
        <PlayerProvider>
          <SfxProvider>{children}</SfxProvider>
        </PlayerProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export function App() {
  const [client] = useState(createQueryClient);
  const [router] = useState(createRouter);
  useSendUnpairedToPairing(router);
  return (
    <Providers client={client}>
      <RouterProvider router={router} />
    </Providers>
  );
}
