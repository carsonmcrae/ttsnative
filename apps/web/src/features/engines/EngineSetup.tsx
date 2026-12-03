// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Install, monitor and remove speech engines from anywhere in the UI.
 * Scope: `EnginePanel` (status, hardware advice, install options with download/disk sizes, live
 *   progress with cancel, failure recovery, removal, a one-click update when the installed runtime
 *   was built from an older lock, a repair when model files are missing, incomplete or fail their
 *   checksum, and the reason in place of the install button on a PC that can never install it) and
 *   `DefaultVoicesBanner` shown when the default Kokoro model can't be used.
 * Does NOT belong: Engine logic (server) or voice selection.
 */
import { Cpu, Download, HardDrive, RefreshCw, Trash2, Wrench } from 'lucide-react';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { useEffect, useId, useRef, useState } from 'react';
import {
  isJobActive,
  useEngines,
  useInstallEngine,
  useJob,
  useEngineJob,
  useUninstallEngine,
} from '@/api/queries';
import type { EngineInfo, InstallOption, JobOut } from '@/api/types';
import { DESIGNER_ENGINE_ID } from '@/api/voiceDesignerQueries';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Badge, Banner } from '@/components/ui/Feedback';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import { JobProgress } from '@/features/jobs/JobProgress';
import { formatBytes } from '@/lib/format';

type JobKind = 'install' | 'update' | 'repair';
/** Updates and repairs run as install jobs (shared progress, cancel and status) flagged in the payload. */
function jobKind(job: JobOut | undefined): JobKind {
  if (job?.payload.update === true) return 'update';
  return job?.payload.repair === true ? 'repair' : 'install';
}
const VERB: Record<JobKind, { doing: string; done: string; noun: string }> = {
  install: { doing: 'Installing', done: 'is ready', noun: 'Installation' },
  update: { doing: 'Updating', done: 'is up to date', noun: 'Update' },
  repair: { doing: 'Repairing', done: 'is repaired', noun: 'Repair' },
};

function useEngineInstall(engine: EngineInfo) {
  const install = useInstallEngine();
  const update = useEngineJob('update');
  const repair = useEngineJob('repair');
  const started = repair.data ?? update.data ?? install.data;
  const job = useJob(started?.id ?? engine.installJobId);
  const engines = useEngines();
  const toast = useToast();
  const notified = useRef<string | null>(null);
  const finished = job.data && !isJobActive(job.data) ? job.data : undefined;
  const refetch = engines.refetch;
  useEffect(() => {
    if (!finished || notified.current === finished.id) return;
    notified.current = finished.id;
    void refetch();
    const verb = VERB[jobKind(finished)];
    const outcome = {
      jobId: finished.id,
      operation: jobKind(finished),
      status: finished.status,
      code: finished.errorCode,
    };
    if (finished.status === 'failed') console.error('[TTSNative] Engine job failed', outcome);
    else console.log('[TTSNative] Engine job finished', outcome);
    if (finished.status === 'succeeded') toast.notify('success', `${engine.name} ${verb.done}`);
    if (finished.status === 'failed')
      toast.notify('error', `${engine.name} ${jobKind(finished)} failed`, finished.message);
  }, [finished, refetch, toast, engine.name]);
  return { install, update, repair, job: job.data };
}

function StatusBadge({ engine, job }: Readonly<{ engine: EngineInfo; job: JobOut | undefined }>) {
  if (engine.status === 'ready' && engine.updateAvailable)
    return <Badge tone="warning">Update available</Badge>;
  if (engine.status === 'ready') return <Badge tone="success">Installed</Badge>;
  if (engine.status === 'installing')
    return <Badge tone="accent">{VERB[jobKind(job)].doing}</Badge>;
  if (engine.status === 'needs_repair') return <Badge tone="danger">Needs repair</Badge>;
  if (engine.status === 'error') return <Badge tone="danger">Needs attention</Badge>;
  return <Badge>{engine.optional ? 'Optional' : 'Not installed'}</Badge>;
}

function storageNote(
  engine: EngineInfo,
  chosen: InstallOption | undefined,
  installed: boolean,
): string {
  if (installed) {
    const device = engine.device ? ` · running on ${engine.device.toUpperCase()}` : '';
    return `Using ${formatBytes(engine.installedBytes)}${device}`;
  }
  return `Needs about ${formatBytes(chosen?.diskBytes ?? 0)} of disk space`;
}

function EngineFacts({
  engine,
  chosen,
  installed,
}: Readonly<{ engine: EngineInfo; chosen: InstallOption | undefined; installed: boolean }>) {
  const storage = storageNote(engine, chosen, installed);
  return (
    <>
      <dl className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
        <div>
          <dt className="sr-only">Hardware</dt>
          <dd className="flex gap-2 text-muted">
            <Cpu size={15} className="mt-0.5 shrink-0 text-subtle" aria-hidden="true" />
            {engine.hardwareNote}
          </dd>
        </div>
        <div>
          <dt className="sr-only">Storage</dt>
          <dd className="flex gap-2 text-muted">
            <HardDrive size={15} className="mt-0.5 shrink-0 text-subtle" aria-hidden="true" />
            {storage}
          </dd>
        </div>
      </dl>
      <p className="text-xs text-subtle">License: {engine.license}</p>
    </>
  );
}

function InstallOptions({
  engine,
  value,
  onChange,
}: Readonly<{ engine: EngineInfo; value: string | undefined; onChange: (id: string) => void }>) {
  const groupName = useId();
  return (
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="mb-2 text-sm font-medium">Choose how to run it</legend>
      {engine.installOptions.map((item) => (
        <label
          key={item.id}
          className={cn(
            'flex cursor-pointer flex-col gap-1 rounded-[var(--radius-md)] border p-3 text-sm transition-colors',
            value === item.id
              ? 'border-accent bg-accent-soft'
              : 'border-line hover:border-line-strong',
          )}
        >
          <span className="flex items-center gap-2 font-medium">
            <input
              type="radio"
              name={groupName}
              value={item.id}
              checked={value === item.id}
              onChange={() => onChange(item.id)}
              className="accent-[var(--accent)]"
            />
            {item.label}
            {item.recommended ? <Badge tone="accent">Recommended</Badge> : null}
          </span>
          <span className="text-[13px] text-muted">{item.description}</span>
          <span className="text-xs text-subtle">
            Download ≈ {formatBytes(item.downloadBytes)} · Disk ≈ {formatBytes(item.diskBytes)}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** What the panel can offer now: nothing new while a job runs, and no install on a PC that can never run it. */
function installState(engine: EngineInfo, job: JobOut | undefined) {
  const active = isJobActive(job) || engine.status === 'installing';
  const present = engine.status === 'ready' || engine.status === 'needs_repair';
  const idle = !present && !active;
  // Windows in S mode never runs software downloaded outside the Store: say so instead of offering it.
  const blocked = idle ? (engine.blockedReason ?? null) : null;
  return { active, present, blocked, installable: idle && !blocked };
}

/**
 * Progress of the running install/update job, why the last one failed, why it couldn't start, or
 * why this PC can't install the engine at all.
 */
function JobFeedback({
  job,
  active,
  engineName,
  blocked,
  requestError,
}: Readonly<{
  job: JobOut | undefined;
  active: boolean;
  engineName: string;
  blocked: string | null;
  requestError: Error | null;
}>) {
  return (
    <>
      {blocked ? (
        <Banner tone="warning" title="Can’t be installed on this PC">
          {blocked}
        </Banner>
      ) : null}
      {active && job ? (
        <JobProgress job={job} label={`${VERB[jobKind(job)].doing} ${engineName}`} />
      ) : null}
      {job?.status === 'failed' ? (
        <Banner tone="error" title={`${VERB[jobKind(job)].noun} failed`}>
          {job.message}
        </Banner>
      ) : null}
      {requestError ? <FailureBanner error={requestError} /> : null}
    </>
  );
}

type EngineJob = ReturnType<typeof useEngineJob>;

/** A repair when model files are damaged, or an update when the runtime was built from an older lock. */
function MaintenanceNotice({
  engine,
  update,
  repair,
}: Readonly<{ engine: EngineInfo; update: EngineJob; repair: EngineJob }>) {
  const repairing = engine.status === 'needs_repair';
  if (!repairing && !(engine.status === 'ready' && engine.updateAvailable)) return null;
  const action = repairing ? repair : update;
  return (
    <Banner
      tone={repairing ? 'error' : 'warning'}
      title={repairing ? 'Model files need repair' : 'Update available'}
    >
      {repairing
        ? `${engine.statusMessage} Your documents, recordings, voices and other models aren't touched.`
        : `This version of the app ships updated runtime packages for ${engine.name}, such as security fixes. Only the changed packages are downloaded. Your voices and model files are kept, and a failed update doesn't remove the current installation.`}
      <div className="mt-3">
        <Button
          size="sm"
          variant="primary"
          icon={repairing ? <Wrench size={15} /> : <RefreshCw size={15} />}
          onClick={() => action.mutate(engine.id)}
          loading={action.isPending}
        >
          {repairing ? 'Repair' : 'Update'} {engine.name}
        </Button>
      </div>
    </Banner>
  );
}

function RemoveEngine({ engine }: Readonly<{ engine: EngineInfo }>) {
  const uninstall = useUninstallEngine();
  const [open, setOpen] = useState(false);
  const description =
    engine.id === DESIGNER_ENGINE_ID
      ? 'This removes the downloaded models and runtime. Your designed voices, audition samples and documents are kept. Reinstall to generate new narration with these voices.'
      : 'The model files are deleted and cached audio is cleared. Your documents and voice recordings are kept. You can reinstall at any time.';
  return (
    <>
      <Button size="sm" variant="ghost" icon={<Trash2 size={15} />} onClick={() => setOpen(true)}>
        Remove
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Remove ${engine.name}?`}
        description={description}
        confirmLabel="Remove"
        busy={uninstall.isPending}
        onConfirm={() => uninstall.mutate(engine.id, { onSettled: () => setOpen(false) })}
      />
    </>
  );
}

export function EnginePanel({
  engine,
  targeted = false,
}: Readonly<{ engine: EngineInfo; targeted?: boolean }>) {
  const headingId = useId();
  const { install, update, repair, job } = useEngineInstall(engine);
  const recommended =
    engine.installOptions.find((option) => option.recommended) ?? engine.installOptions[0];
  const [option, setOption] = useState(recommended?.id);
  const [confirmInstall, setConfirmInstall] = useState(false);
  const { active, present, blocked, installable } = installState(engine, job);
  const chosen = engine.installOptions.find((item) => item.id === option);
  const download = formatBytes(chosen?.downloadBytes ?? 0);
  const designer = engine.id === DESIGNER_ENGINE_ID;
  const startInstall = () => install.mutate({ engineId: engine.id, option });
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!targeted) return;
    const element = panel.current!;
    // Run after the Settings section's focus and scroll effect.
    const frame = requestAnimationFrame(() => {
      element.focus({ preventScroll: true });
      element.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [targeted]);

  return (
    <article
      ref={panel}
      tabIndex={targeted ? -1 : undefined}
      className="flex scroll-mt-3 flex-col gap-4 rounded-[var(--radius-md)] focus:outline-2 focus:outline-offset-4 focus:outline-accent"
      aria-labelledby={headingId}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id={headingId} className="font-semibold">
              {engine.name}
            </h3>
            <StatusBadge engine={engine} job={job} />
            {engine.supportsCloning ? <Badge tone="accent">Voice cloning</Badge> : null}
          </div>
          <p className="mt-1 text-sm text-muted">{engine.description}</p>
        </div>
        {present ? <RemoveEngine engine={engine} /> : null}
      </div>
      <EngineFacts
        engine={engine}
        chosen={chosen}
        installed={present || (active && jobKind(job) !== 'install')}
      />
      {installable && engine.installOptions.length > 1 ? (
        <InstallOptions engine={engine} value={option} onChange={setOption} />
      ) : null}
      {active ? null : <MaintenanceNotice engine={engine} update={update} repair={repair} />}
      <JobFeedback
        job={job}
        active={active}
        engineName={engine.name}
        blocked={blocked}
        requestError={install.error ?? update.error ?? repair.error}
      />
      {installable ? (
        <div>
          <Button
            variant="primary"
            icon={<Download size={16} />}
            onClick={() => (designer ? setConfirmInstall(true) : startInstall())}
            loading={install.isPending}
            className="h-auto min-h-10 max-w-full py-2 whitespace-normal"
          >
            Install {engine.name} ({download})
          </Button>
        </div>
      ) : null}
      {designer ? (
        <ConfirmDialog
          open={confirmInstall}
          onOpenChange={setConfirmInstall}
          title={`Install ${engine.name}?`}
          description={
            chosen
              ? `This downloads about ${download} of models and runtime for local voice design. Allow about ${formatBytes(chosen.diskBytes)} of disk space.`
              : 'This downloads models and a runtime for local voice design.'
          }
          confirmLabel="Start download"
          destructive={false}
          onConfirm={() => {
            setConfirmInstall(false);
            startInstall();
          }}
        />
      ) : null}
    </article>
  );
}

export function DefaultVoicesBanner() {
  const engines = useEngines();
  const kokoro = engines.data?.find((engine) => engine.id === 'kokoro');
  if (!kokoro || kokoro.status === 'ready') return null;
  const title =
    kokoro.status === 'needs_repair'
      ? 'Repair the voice model to keep listening'
      : 'Install the voice model to start listening';
  return (
    <Banner tone="warning" title={title} className="mb-6">
      <div className="mt-3">
        <EnginePanel engine={kokoro} />
      </div>
    </Banner>
  );
}
