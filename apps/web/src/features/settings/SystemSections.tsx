// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Settings sections describing the local system: engines, storage, privacy and diagnostics.
 * Scope: Engine install/remove panels, disk usage by category with cache clearing, the privacy
 *   posture (and whether the server is exposed to the network), version information, who made the
 *   app (project, author, licence and a link to its source), updates and release history (in
 *   features/updates) and a copyable diagnostics report.
 * Does NOT belong: User preferences (PreferenceSections).
 */
import { ClipboardCopy, Lock } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router';
import { describeError } from '@/api/client';
import { useEngines, useSystem } from '@/api/queries';
import type { SystemInfo } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Banner, Skeleton } from '@/components/ui/Feedback';
import { Section } from '@/components/ui/Layout';
import { useToast } from '@/components/ui/Toast';
import { EnginePanel } from '@/features/engines/EngineSetup';
import { PerformanceSettings } from '@/features/engines/PerformanceSettings';
import { ImportedMediaPanel } from '@/features/imported-media/ImportedMediaPanel';
import { JobActivityButton } from '@/features/jobs/JobActivity';
import { AboutUpdates } from '@/features/updates/AboutUpdates';
import { isDesktop } from '@/lib/desktop';
import { formatBytes } from '@/lib/format';
import { AUTHOR, COPYRIGHT, HOMEPAGE, LICENSE, PROJECT } from '@/lib/provenance';

import { appVersion, diagnosticVersion } from '@/lib/version';
import { BackupRecovery } from './BackupRecovery';
import { StoragePanel } from './StoragePanel';
import { onThisComputer } from '@/features/lan/LanIndicator';

export function EnginesSection() {
  const engines = useEngines(true);
  const { hash, search } = useLocation();
  const targeted = hash === '#engines' ? new URLSearchParams(search).get('engine') : null;
  return (
    <Section
      id="engines"
      title="Engines & models"
      description="Model files are downloaded from pinned sources and verified with SHA-256 before use."
    >
      {engines.isPending ? <Skeleton className="h-32" /> : null}
      {engines.isError ? <Banner tone="error">{describeError(engines.error)}</Banner> : null}
      {engines.data?.some((engine) => engine.performance) ? (
        <PerformanceSettings engines={engines.data} />
      ) : null}
      <div className="flex flex-col divide-y divide-line">
        {(engines.data ?? []).map((engine) => (
          <div key={engine.id} className="py-5 first:pt-0 last:pb-0">
            <EnginePanel engine={engine} targeted={engine.id === targeted} />
          </div>
        ))}
      </div>
    </Section>
  );
}

export function StorageSection() {
  return (
    <Section id="storage" title="Storage">
      {onThisComputer() ? (
        <StoragePanel />
      ) : (
        <p className="text-sm text-muted">
          Inspect files and manage storage on the computer running TTSNative.
        </p>
      )}
    </Section>
  );
}

export function MusicEffectsSection() {
  return (
    <Section
      id="music-effects"
      title="Music & sound effects"
      description="Import audio and choose where it plays alongside your reading."
    >
      {onThisComputer() ? (
        <ImportedMediaPanel />
      ) : (
        <p className="text-sm text-muted">
          Import and manage audio on the computer running TTSNative.
        </p>
      )}
    </Section>
  );
}

export function BackupSection() {
  return (
    <Section
      id="backup-recovery"
      title="Backup & recovery"
      description="Back up your library and verify or restore a saved copy."
    >
      <BackupRecovery />
    </Section>
  );
}

export function PrivacySection() {
  const system = useSystem();
  return (
    <Section id="privacy" title="Privacy">
      <ul className="flex flex-col gap-2.5 text-sm">
        {[
          'No accounts, analytics or telemetry.',
          'Documents, recordings and generated audio are processed and stored only on this computer.',
          isDesktop()
            ? 'The only network requests are the downloads you start yourself, web pages you choose to import, books you send to your own Audiobookshelf, and a check for new TTSNative versions on GitHub, which you can turn off under About.'
            : 'The only network requests are the model downloads you start yourself, web pages you choose to import, books you send to your own Audiobookshelf, and your browser loading this page.',
          'Once models are installed, everything works offline.',
        ].map((line) => (
          <li key={line} className="flex gap-2.5">
            <Lock size={15} className="mt-0.5 shrink-0 text-success" />
            {line}
          </li>
        ))}
      </ul>
      {system.data?.networkExposed ? (
        <Banner tone="warning" className="mt-4" title="Network access is on">
          This server accepts connections from other devices on your network (access token
          required). Restart without --allow-network to turn it off.
        </Banner>
      ) : null}
      {system.data?.lanMode ? (
        <Banner tone="warning" className="mt-4" title="LAN mode is on">
          Paired phones and tablets on your network can read and listen. Turn it off in Phones &amp;
          tablets.
        </Banner>
      ) : null}
    </Section>
  );
}

export function diagnosticsReport(info: SystemInfo, webVersion: string): string {
  const gpus = info.gpus.map((gpu) => `${gpu.vendor} ${gpu.name}`).join(', ') || 'none detected';
  return [
    `${PROJECT} web ${diagnosticVersion(webVersion)} / server ${diagnosticVersion(info.version)}`,
    `Python ${info.python} on ${info.platform} (${info.machine}), ${info.cpuCores} logical CPUs`,
    `Memory: ${formatBytes(info.memoryAvailableBytes)} free of ${formatBytes(info.memoryTotalBytes)}`,
    `GPUs: ${gpus}`,
    `ONNX Runtime providers: ${info.onnxProviders.join(', ')}`,
    `Disk free: ${formatBytes(info.storage.freeBytes)}; models ${formatBytes(info.storage.modelsBytes)}; cache ${formatBytes(info.storage.audioCacheBytes)}`,
    `Network exposed: ${info.networkExposed ? 'yes' : 'no'}, LAN mode: ${info.lanMode ? 'on' : 'off'}`,
  ].join('\n');
}

export function AboutSection() {
  const system = useSystem();
  const toast = useToast();
  // The report, when the browser wouldn't copy it.
  const [uncopied, setUncopied] = useState<string | null>(null);
  const version = appVersion();
  const info = system.data;
  return (
    <Section id="about" title="About & diagnostics">
      <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
        {(
          [
            ['App version', version],
            ['Server version', info?.version ?? '…'],
            ['Runtime', info ? `Python ${info.python}` : '…'],
            [
              'System',
              info
                ? `${info.platform} · ${info.cpuCores} CPUs · ${formatBytes(info.memoryTotalBytes)} RAM`
                : '…',
            ],
            [
              'GPU',
              info
                ? info.gpus.map((gpu) => gpu.name).join(', ') || 'None detected (CPU mode)'
                : '…',
            ],
            ['Made by', `${PROJECT} by ${AUTHOR}`],
            [
              'License',
              `${LICENSE}, ${COPYRIGHT}. Model licenses are listed with each engine. The Windows app includes open-source components under their own licences, among them espeak-ng and phonemizer (GPL-3.0) and libsndfile, LAME, mpg123 and GNU libiconv (LGPL-2.1); every one is listed in its THIRD-PARTY-NOTICES.txt.`,
            ],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex flex-col border-b border-line py-1.5">
            <dt className="text-[13px] text-muted">{label}</dt>
            <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        {info ? (
          <Button
            icon={<ClipboardCopy size={15} />}
            onClick={() => {
              const report = diagnosticsReport(info, version);
              // A phone on the home network uses plain HTTP, where browsers offer no clipboard: the
              // report is then shown below to copy by hand instead of the button doing nothing.
              void Promise.resolve()
                .then(() => navigator.clipboard.writeText(report))
                .then(() => {
                  setUncopied(null);
                  toast.notify(
                    'success',
                    'Diagnostics copied',
                    'Review the details before posting them publicly.',
                  );
                })
                .catch(() => {
                  setUncopied(report);
                });
            }}
          >
            Copy diagnostics
          </Button>
        ) : null}
        {onThisComputer() ? <JobActivityButton /> : null}
      </div>
      {uncopied === null ? null : (
        <div className="mt-3">
          <Banner tone="error" title="Copy failed" report={false}>
            Select the details below and copy them. Review them before posting publicly.
          </Banner>
          <textarea
            readOnly
            aria-label="Diagnostics"
            value={uncopied}
            rows={8}
            onFocus={(event) => event.currentTarget.select()}
            className="mt-3 w-full rounded-[var(--radius-md)] border border-line bg-surface-2 p-2 font-mono text-xs"
          />
        </div>
      )}
      <AboutUpdates version={version} />
      <p className="mt-4 text-[13px] text-muted">
        Source code, credits and how to attribute this project:{' '}
        <a
          href={HOMEPAGE}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-accent-text underline-offset-2 hover:underline"
        >
          {HOMEPAGE.replace('https://', '')}
        </a>
      </p>
    </Section>
  );
}
