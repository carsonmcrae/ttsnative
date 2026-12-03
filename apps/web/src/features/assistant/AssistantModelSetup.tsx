// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Present registered model installations and setup downloads.
 * Scope: Recommendation filtering, consent, progress and failed/canceled downloads.
 * Does NOT belong: Download transport or managing an installed model.
 */
import { Cpu, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isJobActive, useJob } from '@/api/queries';
import type { JobOut } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { JobProgress } from '@/features/jobs/JobProgress';
import { formatBytes } from '@/lib/format';
import { AssistantInstalledModels } from './AssistantInstalledModels';
import type { AssistantSetupStatus, useModelSetup } from './queries';

type ModelOffer = AssistantSetupStatus['recommendations'][number];

function ModelRecommendation({
  offer,
  disabled,
  review,
}: Readonly<{ offer: ModelOffer; disabled: boolean; review: () => void }>) {
  return (
    <article className="grid gap-2 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Cpu size={16} aria-hidden="true" />
        <h4 className="text-sm font-semibold">{offer.label}</h4>
        {offer.recommended ? (
          <span className="text-xs text-accent-text">Suggested for this PC</span>
        ) : null}
      </div>
      <p className="text-xs text-muted">
        {offer.use} {offer.speed}
      </p>
      <p className="text-xs text-muted">
        {formatBytes(offer.downloadBytes)} download · {formatBytes(offer.diskBytes)} free disk ·{' '}
        {formatBytes(offer.ramBytes)} estimated available RAM · {formatBytes(offer.vramBytes)}{' '}
        estimated VRAM for GPU use
      </p>
      <Button
        size="sm"
        className="justify-self-start"
        icon={<Download size={14} />}
        disabled={disabled}
        onClick={review}
      >
        Review download
      </Button>
    </article>
  );
}

function DownloadStatus({ job }: Readonly<{ job?: JobOut | null | undefined }>) {
  if (!job) return null;
  if (isJobActive(job)) return <JobProgress job={job} label="Assistant model download" />;
  if (job.status === 'failed' || job.status === 'interrupted')
    return (
      <Banner tone="error" title="Model download failed">
        {job.message}
      </Banner>
    );
  if (job.status === 'canceled')
    return <p className="text-sm text-muted">Download canceled. Choose a model to retry.</p>;
  return null;
}

function ModelDownloads({
  offers,
  pending,
  start,
}: Readonly<{ offers: ModelOffer[]; pending: boolean; start: (model: string) => void }>) {
  const [offer, setOffer] = useState<ModelOffer | null>(null);
  return (
    <>
      <div className="grid gap-2">
        {offers.map((item) => (
          <ModelRecommendation
            key={item.name}
            offer={item}
            disabled={pending}
            review={() => setOffer(item)}
          />
        ))}
      </div>
      {offer ? (
        <ConfirmDialog
          open
          onOpenChange={closeOnly(() => setOffer(null))}
          title={'Download ' + offer.label + '?'}
          description={
            'Ollama will download ' + formatBytes(offer.downloadBytes) + ' to its model drive.'
          }
          confirmLabel="Start download"
          destructive={false}
          onConfirm={() => {
            start(offer.name);
            setOffer(null);
          }}
        />
      ) : null}
    </>
  );
}

export function AssistantModelSetup({
  setup,
  actions,
  refresh,
  busy,
  onReady,
}: Readonly<{
  setup: AssistantSetupStatus;
  actions: ReturnType<typeof useModelSetup>;
  refresh: () => void;
  busy: boolean;
  onReady: (model: string, allowAppActions: boolean) => void;
}>) {
  const { runtime, recommendations, verified, activeDownload } = setup;
  const models = runtime.models ?? [];
  const activeId = activeDownload?.id ?? actions.download.data?.id;
  const download = useJob(activeId);
  const job = download.data ?? activeDownload ?? actions.download.data;
  const status = download.data?.status;

  useEffect(() => {
    if (
      status === 'succeeded' ||
      status === 'canceled' ||
      status === 'failed' ||
      status === 'interrupted'
    )
      refresh();
  }, [status, refresh]);

  return (
    <section className="grid gap-3" aria-label="Local model setup">
      <StatusRegion className="text-sm text-muted">
        {setup.runtime.provider === 'llama-cpp'
          ? 'llama.cpp is running in local-only mode.'
          : 'Ollama is running in local-only mode.'}
      </StatusRegion>
      {models.length ? (
        <AssistantInstalledModels
          provider={setup.runtime.provider === 'llama-cpp' ? 'llama-cpp' : 'ollama'}
          models={models}
          verified={verified}
          verify={actions.verify}
          remove={actions.remove}
          busy={busy}
          onReady={onReady}
        />
      ) : (
        <p className="text-sm text-muted">
          Choose a model to install. The download starts after you confirm.
        </p>
      )}
      <DownloadStatus job={job} />
      <ModelDownloads
        offers={recommendations.filter((item) => !models.some(({ name }) => name === item.name))}
        pending={actions.download.isPending || Boolean(job && isJobActive(job))}
        start={actions.download.mutate}
      />
    </section>
  );
}
