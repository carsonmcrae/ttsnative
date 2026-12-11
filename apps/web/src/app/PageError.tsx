// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: What a page shows instead of crashing, inside the app's chrome.
 * Scope: A part of the app that couldn't be fetched (most often because the server isn't reachable,
 *   for example when the app was opened from the offline copy, or because the app was updated)
 *   gets a plain explanation; any other failure gets its message. Both offer Retry, which loads the
 *   page again from the server.
 * Does NOT belong: Errors from API requests (shown where they happen) or the reconnect banner.
 */
import { AlertTriangle, WifiOff } from 'lucide-react';
import { useMemo } from 'react';
import { useLocation, useRouteError } from 'react-router';
import { describeError } from '@/api/client';
import { buttonClasses } from '@/components/ui/Button';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { EmptyState } from '@/components/ui/Feedback';
import { Panel, usePageTitle } from '@/components/ui/Layout';
import { reportError } from '@/lib/errorReports';

/** Chromium, Firefox and Safari word a failed lazy import differently. */
const UNFETCHED = /dynamically imported module|importing a module script failed|module script/i;

export function PageError() {
  const error = useRouteError();
  const failure = useMemo(
    () => (typeof error === 'object' && error !== null ? error : {}),
    [error],
  );
  const report = reportError(failure, 'page');
  const { pathname, search } = useLocation();
  const unfetched = error instanceof Error && UNFETCHED.test(error.message);
  const title = unfetched ? "This page couldn't load" : 'Something went wrong';
  usePageTitle(title);
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-6 sm:px-6 sm:py-10">
      <Panel>
        <EmptyState
          icon={unfetched ? <WifiOff size={26} /> : <AlertTriangle size={26} />}
          title={title}
          actions={
            // A full page load, not an in-app link: it fetches the app again.
            <a
              href={`${pathname}${search}`}
              className={buttonClasses('primary', 'md', 'max-sm:h-11')}
            >
              Retry
            </a>
          }
        >
          {unfetched
            ? 'Part of TTSNative could not be loaded. Check that the app is running, then retry to load a fresh copy of the page.'
            : describeError(failure)}
          <ErrorReference report={report} />
        </EmptyState>
      </Panel>
    </div>
  );
}
