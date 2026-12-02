// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Manage the optional Kokoro accelerator.
 * Scope: User-consented install and removal, runtime state and diagnostics.
 * Does NOT belong: Configuring the OS or installing a GPU driver.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { describeError } from '@/api/client';
import {
  isJobActive,
  keys,
  useInstallKokoroAccelerator,
  useJob,
  useRemoveKokoroAccelerator,
} from '@/api/queries';
import type { AcceleratorInfo, JobOut } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Banner } from '@/components/ui/Feedback';
import { JobProgress } from '@/features/jobs/JobProgress';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { formatBytes } from '@/lib/format';

type Action = 'install' | 'remove';

function RuntimeConsent({
  action,
  download,
  busy,
  cancel,
  confirm,
}: Readonly<{
  action: Action;
  download: string;
  busy: boolean;
  cancel: () => void;
  confirm: () => void;
}>) {
  const removing = action === 'remove';
  return (
    <ConfirmDialog
      open
      onOpenChange={cancel}
      title={
        removing ? 'Remove the optional NVIDIA runtime?' : 'Download the optional NVIDIA runtime?'
      }
      description={
        removing
          ? 'Remove the optional NVIDIA files and generate new Kokoro speech on the CPU.'
          : `TTSNative will download ${download} bytes from the official package registry and verify each file. The runtime is installed in TTSNative’s data folder and uses your existing NVIDIA driver.`
      }
      confirmLabel={removing ? 'Remove' : 'Download and install'}
      destructive={removing}
      busy={busy}
      onConfirm={confirm}
    />
  );
}

function RuntimeActivity({ job, error }: Readonly<{ job: JobOut | undefined; error: unknown }>) {
  return (
    <>
      {job && isJobActive(job) ? (
        <JobProgress job={job} label="Installing the optional NVIDIA runtime" />
      ) : null}
      {job?.status === 'failed' ? <Banner tone="error">{job.message}</Banner> : null}
      {error ? <Banner tone="error">{describeError(error)}</Banner> : null}
    </>
  );
}

export function AcceleratorPanel({
  accelerator,
  engineReady,
}: Readonly<{ accelerator: AcceleratorInfo; engineReady: boolean }>) {
  const [action, setAction] = useState<Action | null>(null);
  const install = useInstallKokoroAccelerator();
  const remove = useRemoveKokoroAccelerator();
  const job = useJob(install.data?.id ?? accelerator.jobId);
  const cache = useQueryClient();
  const status = job.data?.status;
  useEffect(() => {
    if (status && status !== 'queued' && status !== 'running') {
      void cache.invalidateQueries({ queryKey: keys.engines });
    }
  }, [cache, status]);

  const present = accelerator.status === 'installed' || accelerator.status === 'needs_repair';
  const active = isJobActive(job.data) || Boolean(accelerator.jobId);
  const busy = install.isPending || remove.isPending || active;
  const requestError = install.error ?? remove.error;
  const canManage = onThisComputer();
  const installLabel = present ? 'Reinstall NVIDIA CUDA' : 'Add NVIDIA CUDA';
  const download = accelerator.downloadBytes.toLocaleString();
  return (
    <div className="grid gap-3 rounded-[var(--radius-md)] border border-line bg-surface p-3">
      <p className="text-sm font-medium">Optional NVIDIA CUDA runtime</p>
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted">Download</dt>
          <dd className="font-medium">{formatBytes(accelerator.downloadBytes)}</dd>
        </div>
        <div>
          <dt className="text-muted">Installed size</dt>
          <dd className="font-medium">{formatBytes(accelerator.diskBytes)}</dd>
        </div>
        <div>
          <dt className="text-muted">Free space needed</dt>
          <dd className="font-medium">{formatBytes(accelerator.stagingBytes)}</dd>
        </div>
      </dl>
      {engineReady ? null : (
        <p className="text-sm text-muted">Install the Kokoro voice model first.</p>
      )}
      {accelerator.blockedReason ? (
        <p className="text-sm text-muted">{accelerator.blockedReason}</p>
      ) : (
        <p className="text-sm text-muted">
          Requires Windows x64 and an NVIDIA driver that supports CUDA 13.
        </p>
      )}
      <RuntimeActivity job={job.data} error={requestError} />
      {canManage ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={busy || !engineReady || Boolean(accelerator.blockedReason)}
            onClick={() => setAction('install')}
          >
            {installLabel}
          </Button>
          {present ? (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAction('remove')}>
              Remove NVIDIA CUDA
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted">Manage this runtime on the computer running TTSNative.</p>
      )}
      {action ? (
        <RuntimeConsent
          action={action}
          download={download}
          busy={install.isPending || remove.isPending}
          cancel={() => setAction(null)}
          confirm={() => {
            const close = { onSettled: () => setAction(null) };
            if (action === 'remove') remove.mutate(undefined, close);
            else install.mutate(accelerator.downloadBytes, close);
          }}
        />
      ) : null}
    </div>
  );
}
