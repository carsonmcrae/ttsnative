// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: One shared view of TTSNative updates for the whole UI.
 * Scope: In the desktop app: its version and settings, an automatic check when the UI opens and every
 *   six hours (the app itself limits real checks to one per 12 hours and remembers what it found),
 *   checking on request, remind me later, turning automatic checks on or off, and installing with
 *   a verified library backup, installer progress, and failure messages. In a browser it reports that
 *   updates come from the source code instead.
 * Does NOT belong: How updates are shown (UpdateNotice, UpdateDialog, AboutUpdates) or the commands
 *   themselves (lib/desktop.ts).
 */
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api } from '@/api/client';
import type { components } from '@/api/schema.gen';
import type { CheckResult, DesktopInfo, FoundUpdate } from '@/lib/desktop';
import { desktop, isDesktop } from '@/lib/desktop';
import { createErrorReport, reportError, type ErrorReport } from '@/lib/errorReports';

const RECHECK_MS = 6 * 60 * 60 * 1000;

export type InstallState =
  | { phase: 'idle' }
  | { phase: 'backup' }
  | { phase: 'retrying'; attempt: number; attempts: number; download: boolean }
  | { phase: 'downloading'; percent: number | null }
  | { phase: 'verifying' }
  | { phase: 'installing' }
  | { phase: 'failed'; step: 'backup' | 'installer'; message: string; report: ErrorReport };

export interface Updates {
  desktop: boolean;
  info: DesktopInfo | null;
  result: CheckResult | null;
  /** A newer version found by the last check (also while reminded later). */
  available: FoundUpdate | null;
  checking: boolean;
  install: InstallState;
  /** The notice is hidden for this session (after Remind me later). */
  dismissed: boolean;
  checkNow: () => Promise<void>;
  /** Hide the notice and don't announce this version again for three days. */
  remindLater: (version: string) => Promise<void>;
  installNow: (version?: string) => Promise<void>;
  setAutoCheck: (enabled: boolean) => Promise<void>;
}

const nothing = async () => undefined;

/** Outside the desktop app (a browser, or a screen rendered on its own) there is nothing to update. */
const BROWSER_UPDATES: Updates = {
  desktop: false,
  info: null,
  result: null,
  available: null,
  checking: false,
  install: { phase: 'idle' },
  dismissed: true,
  checkNow: nothing,
  remindLater: nothing,
  installNow: nothing,
  setAutoCheck: nothing,
};

const UpdatesContext = createContext<Updates>(BROWSER_UPDATES);

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function UpdatesProvider({ children }: Readonly<{ children: ReactNode }>) {
  const inDesktop = isDesktop();
  const cache = useQueryClient();
  const [info, setInfo] = useState<DesktopInfo | null>(null);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [install, setInstall] = useState<InstallState>({ phase: 'idle' });
  const [dismissed, setDismissed] = useState(false);
  const installing = useRef(false);

  const check = useCallback(async (manual: boolean) => {
    const reference = createErrorReport().id;
    setChecking(true);
    try {
      const found = await desktop.check(manual, reference);
      if (found.status === 'failed')
        reportError(found, 'runtime', 'update_check_failed', reference);
      setResult(found);
      if (manual) setDismissed(false);
    } catch (error) {
      setResult({ status: 'failed', message: message(error) });
    } finally {
      setChecking(false);
      setInfo(await desktop.info().catch(() => null));
    }
  }, []);

  useEffect(() => {
    if (!inDesktop) return undefined;
    const first = globalThis.setTimeout(() => void check(false), 0);
    const timer = globalThis.setInterval(() => void check(false), RECHECK_MS);
    return () => {
      globalThis.clearTimeout(first);
      globalThis.clearInterval(timer);
    };
  }, [inDesktop, check]);

  const available =
    result?.status === 'available' || result?.status === 'snoozed' ? result.update : null;

  const value = useMemo<Updates>(
    () => ({
      desktop: inDesktop,
      info,
      result,
      available,
      checking,
      install,
      dismissed: dismissed || result?.status === 'snoozed',
      checkNow: () => check(true),
      remindLater: async (version: string) => {
        setDismissed(true);
        await desktop.snooze(version).catch(() => undefined);
      },
      installNow: async (version = available?.version) => {
        if (installing.current || !version) return;
        const reference = createErrorReport().id;
        installing.current = true;
        let step: 'backup' | 'installer' = 'backup';
        try {
          setInstall({ phase: 'backup' });
          // The server checks available space, snapshots the library and verifies the finished ZIP
          // before returning it. The release feed has no data compatibility field, so back up for
          // every explicit in-app update.
          const backup = await api<components['schemas']['ArchiveInfo']>('/api/recovery/archives', {
            method: 'POST',
            json: { scope: 'complete', origin: 'pre-update' },
          });
          if (!(backup?.scope === 'complete' && backup.compatible)) {
            throw new Error('TTSNative could not confirm the Complete library backup.');
          }
          void cache.invalidateQueries({ queryKey: ['portable-backups'] });
          void cache.invalidateQueries({ queryKey: ['storage'] });
          step = 'installer';
          setInstall({ phase: 'downloading', percent: null });
          await desktop.install(version, reference, (event) => {
            if (event.event === 'retrying') {
              setInstall({
                phase: 'retrying',
                attempt: event.attempt,
                attempts: event.attempts,
                download: event.download,
              });
            } else if (event.event === 'downloading') {
              const percent = event.total
                ? Math.round((100 * event.downloaded) / event.total)
                : null;
              setInstall({ phase: 'downloading', percent });
            } else {
              if (event.event === 'backup') step = 'backup';
              if (event.event === 'installing') step = 'installer';
              setInstall({ phase: event.event });
            }
          });
        } catch (error) {
          const report = reportError(error, 'runtime', 'install_failed', reference);
          setInstall({ phase: 'failed', step, message: message(error), report });
        } finally {
          installing.current = false;
        }
      },
      setAutoCheck: async (enabled: boolean) => {
        await desktop.setAutoCheck(enabled);
        setInfo((current) => (current ? { ...current, autoCheck: enabled } : current));
      },
    }),
    [inDesktop, info, result, available, checking, install, dismissed, check, cache],
  );
  return <UpdatesContext.Provider value={value}>{children}</UpdatesContext.Provider>;
}

export function useUpdates(): Updates {
  return useContext(UpdatesContext);
}

export function useUpdateInProgress(): boolean {
  const { phase } = useUpdates().install;
  return phase !== 'idle' && phase !== 'failed';
}
