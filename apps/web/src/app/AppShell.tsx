// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Application chrome shared by every route.
 * Scope: Skip link, desktop title bar and sidebar (with engine alerts, the speech API in-use sign,
 *   LAN mode, the version and the project website), the phone tab bar, the reconnect banner,
 *   routed pages, the docked player, and the desktop update notice and What's new.
 * Does NOT belong: Page content or player logic.
 */
import {
  AudioLines,
  BookHeadphones,
  BookOpen,
  CircleHelp,
  Globe,
  Info,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Settings,
  Speech,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { useEngines } from '@/api/queries';
import type { EngineInfo } from '@/api/types';
import { cn } from '@/lib/cn';
import { readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';
import { isDesktop } from '@/lib/desktop';
import { AssistantLauncher } from '@/features/assistant/AssistantLauncher';
import { GlobalSearch, SearchTrigger, useGlobalSearch } from '@/features/discovery/GlobalSearch';
import { GuideSpotlight } from '@/features/help/GuideSpotlight';
import { WalkthroughCard } from '@/features/help/WalkthroughCard';
import { WalkthroughProvider } from '@/features/help/WalkthroughProvider';
import { LanIndicator, onThisComputer } from '@/features/lan/LanIndicator';
import { ChapterInsertionProvider } from '@/features/manuscripts/ChapterInsertion';
import { PlayerBar } from '@/features/player/PlayerBar';
import { OptionalSetupNotice } from '@/features/settings/OptionalComponentsSection';
import { UpdateNotice } from '@/features/updates/UpdateNotice';
import { UpdatesProvider } from '@/features/updates/UpdatesProvider';
import { WhatsNew } from '@/features/updates/WhatsNew';
import { baseVersion } from '@/lib/releaseHistory';
import { appVersion } from '@/lib/version';
import { ConnectionBanner } from './ConnectionBanner';
import { DesktopTitleBar } from './DesktopTitleBar';
import { DesktopZoomProvider } from './DesktopZoom';
import { SpeechApiIndicator } from './SpeechApiIndicator';

const NAV: readonly {
  to: string;
  label: string;
  group: string;
  icon: ReactNode;
  hostOnly?: boolean;
}[] = [
  { to: '/library', label: 'Library', group: 'Documents', icon: <BookOpen size={19} /> },
  {
    to: '/write',
    label: 'Writing desk',
    group: 'Documents',
    icon: <PenLine size={19} />,
    hostOnly: true,
  },
  {
    to: '/simple-tts',
    label: 'Simple TTS',
    group: 'Documents',
    icon: <Speech size={19} aria-hidden="true" />,
  },
  { to: '/voices', label: 'Voices', group: 'Voice tools', icon: <AudioLines size={19} /> },
  { to: '/studio', label: 'Voice Studio', group: 'Voice tools', icon: <Mic size={19} /> },
  { to: '/exports', label: 'Exports', group: 'Documents', icon: <BookHeadphones size={19} /> },
  { to: '/settings', label: 'Settings', group: 'App', icon: <Settings size={19} /> },
  { to: '/help', label: 'Help & Tutorials', group: 'App', icon: <CircleHelp size={19} /> },
];
const NAV_GROUPS = ['Documents', 'Voice tools', 'App'];
const SIDEBAR = 'ttsnative.sidebar.collapsed';

function Brand() {
  return (
    <Link
      to="/library"
      aria-label="TTSNative Home"
      title="Library home"
      className="flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-accent"
    >
      <img src="/favicon.svg" alt="" className="size-8 shrink-0" />
      <span className="truncate text-[15px] font-bold tracking-tight group-data-[collapsed=true]:sr-only">
        TTS<span className="text-accent-text">Native</span>
      </span>
    </Link>
  );
}

/** Sidebar status for the default voice engine (and whether the local server answers at all). */
function engineStatus(offline: boolean, engines: readonly EngineInfo[] | undefined) {
  if (offline) return { label: 'Server offline', dot: 'bg-danger' };
  const status = engines?.find((engine) => engine.id === 'kokoro')?.status;
  if (status === 'ready') return null;
  if (status === 'installing') return { label: 'Installing voices…', dot: 'bg-warning' };
  if (status === 'needs_repair') return { label: 'Voices need repair', dot: 'bg-danger' };
  return { label: 'Voices not installed', dot: 'bg-warning' };
}

function EngineStatus() {
  const engines = useEngines();
  const status = engineStatus(engines.isError, engines.data);
  if (!status) return null;
  return (
    <NavLink
      to="/settings#engines"
      title={status.label}
      className="flex min-h-8 items-center gap-2 rounded-[var(--radius-md)] px-2 text-xs text-muted group-data-[collapsed=true]:justify-center hover:bg-surface-2"
    >
      <span className={cn('size-2 shrink-0 rounded-full', status.dot)} aria-hidden="true" />
      <span className="group-data-[collapsed=true]:sr-only">{status.label}</span>
    </NavLink>
  );
}

/** The version this copy runs, leading to About (What's new and the release history). */
function VersionLink() {
  const version = baseVersion(appVersion());
  return (
    <Link
      to="/settings#about"
      title={`Version ${version}`}
      className="flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-md)] px-2 text-xs text-muted group-data-[collapsed=true]:w-full group-data-[collapsed=true]:justify-center hover:bg-surface-2"
    >
      <Info size={14} className="shrink-0" aria-hidden="true" />
      <span className="truncate group-data-[collapsed=true]:sr-only">Version {version}</span>
    </Link>
  );
}

function WebsiteLink() {
  return (
    <a
      href="https://ttsnative.com/"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Open TTSNative website"
      title="Open TTSNative website"
      className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-md)] text-muted hover:bg-surface-2 hover:text-text"
    >
      <Globe size={16} aria-hidden="true" />
    </a>
  );
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex h-10 items-center gap-3 rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors group-data-[collapsed=true]:justify-center group-data-[collapsed=true]:px-0',
    isActive ? 'bg-accent-soft text-accent-text' : 'text-muted hover:bg-surface-2 hover:text-text',
  );

function Sidebar({ onSearch }: Readonly<{ onSearch: () => void }>) {
  const [collapsed, setCollapsed] = useState(() => readDeviceSetting(SIDEBAR) === true);
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  function toggle() {
    saveDeviceSetting(SIDEBAR, !collapsed);
    setCollapsed(!collapsed);
  }
  return (
    <aside
      data-immersive-shell-chrome
      data-collapsed={collapsed}
      className="group hidden w-(--app-sidebar-width) shrink-0 flex-col gap-4 border-r border-line bg-sidebar px-2.5 py-3 md:flex"
    >
      <div className="flex min-h-9 items-center justify-between px-1 group-data-[collapsed=true]:flex-col group-data-[collapsed=true]:gap-2 group-data-[collapsed=true]:px-0">
        <Brand />
        <button
          type="button"
          aria-label={label}
          title={label}
          aria-controls="desktop-sidebar-nav"
          aria-expanded={!collapsed}
          onClick={toggle}
          className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-md)] text-muted hover:bg-surface-2 hover:text-text"
        >
          <ToggleIcon size={17} aria-hidden="true" />
        </button>
      </div>
      <SearchTrigger compact={collapsed} onOpen={onSearch} />
      <nav
        aria-label="Main"
        id="desktop-sidebar-nav"
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto"
      >
        {NAV_GROUPS.map((group) => (
          <section key={group} aria-label={group} className="flex flex-col gap-1">
            <p
              aria-hidden="true"
              className="px-3 text-[11px] font-medium text-muted group-data-[collapsed=true]:sr-only"
            >
              {group}
            </p>
            {NAV.filter((item) => item.group === group && (!item.hostOnly || onThisComputer())).map(
              (item) => (
                <NavLink key={item.to} to={item.to} title={item.label} className={linkClass}>
                  {item.icon}
                  <span className="group-data-[collapsed=true]:sr-only">{item.label}</span>
                </NavLink>
              ),
            )}
          </section>
        ))}
      </nav>
      <div className="flex flex-col gap-1 border-t border-line pt-2">
        <EngineStatus />
        <SpeechApiIndicator variant="sidebar" />
        <LanIndicator />
        <div className="flex items-center gap-1 group-data-[collapsed=true]:flex-col">
          <VersionLink />
          <WebsiteLink />
        </div>
      </div>
    </aside>
  );
}

function Shell() {
  const search = useGlobalSearch();
  const openSearch = () => search.setOpen(true);
  return (
    <DesktopZoomProvider>
      <UpdatesProvider>
        {/* overflow-clip, not hidden: a hidden box can still be scrolled by scrollIntoView or focus,
          which slid the whole shell up and left the sidebar ending mid-screen. */}
        <div
          data-app-shell
          className="flex h-dvh flex-col overflow-clip [--app-sidebar-width:0px] md:[--app-sidebar-width:15rem] md:has-[aside[data-collapsed=true]]:[--app-sidebar-width:3.75rem]"
        >
          <a
            href="#main"
            className="sr-only z-50 rounded-md bg-accent px-3 py-2 text-accent-fg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
          >
            Skip to content
          </a>
          <DesktopTitleBar nativeWindow={isDesktop()} />
          <div className="flex min-h-0 flex-1">
            <Sidebar onSearch={openSearch} />
            <div className="flex min-w-0 flex-1 flex-col">
              <div
                data-immersive-shell-chrome
                className="flex items-center gap-2 border-b border-line bg-sidebar px-3 py-1 md:hidden"
              >
                <div className="min-w-0 flex-1">
                  <SearchTrigger onOpen={openSearch} />
                </div>
                <WebsiteLink />
              </div>
              <ConnectionBanner />
              <div data-immersive-shell-chrome>
                <UpdateNotice />
                <OptionalSetupNotice />
                <WhatsNew version={appVersion()} />
              </div>
              <div className="relative flex min-h-0 flex-1 flex-col">
                <ChapterInsertionProvider>
                  <main
                    id="main"
                    tabIndex={-1}
                    className="relative min-h-0 flex-1 scrollbar-thin overflow-y-auto focus:outline-none"
                  >
                    <div data-immersive-shell-chrome>
                      <WalkthroughCard />
                      <GuideSpotlight />
                    </div>
                    <Outlet />
                  </main>
                  <div data-immersive-shell-chrome>
                    <AssistantLauncher />
                  </div>
                </ChapterInsertionProvider>
              </div>
              <div data-app-player className="shrink-0">
                <PlayerBar />
              </div>
              <nav
                data-immersive-shell-chrome
                aria-label="Main"
                className="grid grid-cols-7 border-t border-line bg-sidebar pb-[env(safe-area-inset-bottom)] md:hidden"
              >
                {NAV.filter((item) => !item.hostOnly).map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={item.label}
                    className={({ isActive }) =>
                      cn(
                        'relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
                        isActive ? 'bg-accent-soft text-accent-text' : 'text-muted',
                      )
                    }
                  >
                    {item.icon}
                    {item.label
                      .replace('Simple TTS', 'TTS')
                      .replace('Voice Studio', 'Studio')
                      .replace('Help & Tutorials', 'Help')}
                    {item.to === '/settings' ? <SpeechApiIndicator variant="tab" /> : null}
                  </NavLink>
                ))}
              </nav>
            </div>
          </div>
        </div>
        {search.open ? <GlobalSearch onClose={() => search.setOpen(false)} /> : null}
      </UpdatesProvider>
    </DesktopZoomProvider>
  );
}

export function AppShell() {
  return (
    <WalkthroughProvider>
      <Shell />
    </WalkthroughProvider>
  );
}
