// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Show recent local background activity after progress bars and notifications disappear.
 * Scope: Job types, outcomes, and safe troubleshooting details.
 * Does NOT belong: Job payloads, document titles, voice descriptions, file paths or raw runtime logs.
 */
import { Clock3, RefreshCw } from 'lucide-react';
import { useRef, useState } from 'react';
import { describeError } from '@/api/client';
import { useRecentJobs } from '@/api/queries';
import type { JobOut } from '@/api/types';
import { DESIGNER_ENGINE_ID, DESIGNER_ENGINE_LABEL } from '@/api/voiceDesignerQueries';
import { Button } from '@/components/ui/Button';
import { closeOnly, Dialog } from '@/components/ui/Dialog';
import { Badge, Banner, StatusRegion } from '@/components/ui/Feedback';

const ENGINES = new Map<unknown, string>([
  ['kokoro', 'Kokoro'],
  ['chatterbox', 'Chatterbox Turbo'],
  ['piper', 'Piper'],
  ['piper-ru', 'Piper Russian'],
  [DESIGNER_ENGINE_ID, DESIGNER_ENGINE_LABEL],
]);

const JOB_NAMES = new Map([
  ['export', 'Audiobook export'],
  ['audiobookshelf', 'Send export to Audiobookshelf'],
  ['voice-design', 'Generate Voice Designer auditions'],
  ['voice-build', 'Build a studio voice'],
  ['voice-styles', 'Generate voice styles'],
  ['voice-tune', 'Fine-tune a studio voice'],
]);

const STATES = {
  queued: { label: 'Queued', tone: 'neutral' },
  running: { label: 'In progress', tone: 'accent' },
  succeeded: { label: 'Completed', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  canceled: { label: 'Canceled', tone: 'neutral' },
  interrupted: { label: 'Interrupted', tone: 'warning' },
  paused: { label: 'Paused', tone: 'warning' },
} as const;

function titleFor(job: JobOut): string {
  if (job.kind !== 'install') return JOB_NAMES.get(job.kind) ?? 'Background job';
  if (job.payload.accelerator === 'cuda') return 'Install Kokoro NVIDIA acceleration';
  const name = ENGINES.get(job.payload.engineId) ?? 'speech engine';
  if (job.payload.repair === true) return `Repair ${name}`;
  if (job.payload.update === true) return `Update ${name}`;
  return `Install ${name}`;
}

function JobActivityEntry({ job }: Readonly<{ job: JobOut }>) {
  const { label, tone } = STATES[job.status];
  const errorCode = job.status === 'failed' ? job.errorCode : null;
  // The model downloader constructs these messages from pinned filenames and HTTP host/status.
  const modelFailure =
    job.kind === 'install' && ['download_failed', 'checksum_mismatch'].includes(errorCode ?? '');
  return (
    <li className="grid gap-1.5 border-b border-line py-3 first:pt-0 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-medium">{titleFor(job)}</p>
        <Badge tone={tone}>{label}</Badge>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        <time dateTime={job.updatedAt}>{new Date(job.updatedAt).toLocaleString()}</time>
        {job.status === 'running' ? <span>{Math.round(job.progress * 100)}%</span> : null}
        {errorCode ? <code>{errorCode}</code> : null}
      </div>
      {modelFailure ? <p className="text-sm break-words text-muted">{job.message}</p> : null}
    </li>
  );
}

export function JobActivityButton() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const activity = useRecentJobs(open);
  return (
    <>
      <Button ref={trigger} icon={<Clock3 size={15} />} onClick={() => setOpen(true)}>
        View activity log
      </Button>
      <Dialog
        open={open}
        onOpenChange={closeOnly(() => setOpen(false))}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus();
        }}
        title="Activity log"
        description="Recent model downloads, voice jobs and exports on this computer."
        size="lg"
        footer={
          <Button
            icon={<RefreshCw size={15} />}
            loading={activity.isFetching}
            onClick={() => void activity.refetch()}
          >
            Refresh
          </Button>
        }
      >
        {activity.isPending ? <StatusRegion>Loading recent activity…</StatusRegion> : null}
        {activity.isError ? (
          <Banner tone="error" title="Couldn’t load activity">
            {describeError(activity.error)}
          </Banner>
        ) : null}
        {activity.data?.length === 0 ? (
          <p className="text-sm text-muted">No background jobs yet.</p>
        ) : null}
        {activity.data?.length ? (
          <ol aria-label="Recent activity">
            {activity.data.map((job) => (
              <JobActivityEntry key={job.id} job={job} />
            ))}
          </ol>
        ) : null}
      </Dialog>
    </>
  );
}
