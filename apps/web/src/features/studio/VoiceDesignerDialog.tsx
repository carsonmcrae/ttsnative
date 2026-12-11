// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Turn a text description into audition samples and save selected voices.
 * Scope: Optional local model setup, generation feedback, comparison, and private profile save.
 * Does NOT belong: Model execution or the saved voice profile controls.
 */
import { Sparkles } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { describeError } from '@/api/client';
import type { EngineInfo } from '@/api/types';
import { DESIGNER_ENGINE_ID } from '@/api/voiceDesignerQueries';
import { Button, buttonClasses } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { Banner, ProgressBar, StatusRegion } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { EnginePanel } from '@/features/engines/EngineSetup';
import { JobActivityButton } from '@/features/jobs/JobActivity';
import { reportError } from '@/lib/errorReports';
import { useVoiceDesign } from './useVoiceDesign';
import { VOICE_NAME_LIMIT, VoiceDesignInputs } from './VoiceDesignInputs';
import { VoiceDesignResults } from './VoiceDesignResults';

type Design = ReturnType<typeof useVoiceDesign>;

function DesignProgress({ design }: Readonly<{ design: Design }>) {
  const { job, active, cancel } = design;
  if (!job) return null;
  if (active) {
    return (
      <div className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-line bg-surface-2 p-4">
        <ProgressBar label="Generating voices" value={job.progress} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusRegion className="text-sm text-muted">{job.message}</StatusRegion>
          <Button onClick={() => cancel.mutate(job.id)} loading={cancel.isPending} size="sm">
            Cancel generation
          </Button>
        </div>
      </div>
    );
  }
  if (job.status === 'canceled') {
    return <Banner title="Generation canceled">You can edit the description and try again.</Banner>;
  }
  if (job.status === 'failed' || job.status === 'interrupted') {
    return (
      <Banner
        tone="error"
        title="Voice generation stopped"
        report={reportError(job, 'runtime', 'voice_generation_stopped')}
      >
        {job.message}
      </Banner>
    );
  }
  return null;
}

function DesignerSetup({ engine }: Readonly<{ engine: EngineInfo | undefined }>) {
  if (!engine) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Banner title="Voice Designer is unavailable">
          Check which speech engines are available on this computer.
        </Banner>
        <Link to={`/settings?engine=${DESIGNER_ENGINE_ID}#engines`} className={buttonClasses()}>
          Open engine settings
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm leading-relaxed text-muted">
        Install the optional models to generate and use designed voices on this computer. Generating
        samples can take a few minutes.
      </p>
      <EnginePanel engine={engine} />
      <div>
        <JobActivityButton />
      </div>
    </div>
  );
}

function LoadingSamples({ design }: Readonly<{ design: Design }>) {
  const { generation, edit } = design;
  if (generation.isPending) return <StatusRegion>Loading audition samples…</StatusRegion>;
  return (
    <Banner
      tone="error"
      title="No audition samples available"
      report={generation.error ? reportError(generation.error, 'query') : undefined}
    >
      <div className="flex flex-wrap gap-2">
        {generation.error ? <p className="basis-full">{describeError(generation.error)}</p> : null}
        <Button size="sm" onClick={() => void generation.refetch()}>
          Retry samples
        </Button>
        <Button size="sm" onClick={edit}>
          Edit voice description
        </Button>
      </div>
    </Banner>
  );
}

function GenerationForm({ design, ready }: Readonly<{ design: Design; ready: boolean }>) {
  const { draft, setDraft, active, busy, completedId, start, cancel, status } = design;
  return (
    <>
      {ready && !completedId ? (
        <VoiceDesignInputs draft={draft} onChange={setDraft} disabled={active || busy} />
      ) : null}
      <DesignProgress design={design} />
      {start.error ? <FailureBanner error={start.error} title="Couldn’t generate voices" /> : null}
      {cancel.error ? (
        <FailureBanner error={cancel.error} title="Couldn’t cancel generation" />
      ) : null}
      {status.isError ? (
        <Banner
          tone="error"
          title="Couldn’t check generation progress"
          report={reportError(status.error, 'query')}
        >
          <p>{describeError(status.error)}</p>
          <Button size="sm" className="mt-2" onClick={() => void status.refetch()}>
            Retry progress check
          </Button>
        </Banner>
      ) : null}
      {completedId ? <LoadingSamples design={design} /> : null}
    </>
  );
}

function ComparisonForm({ design }: Readonly<{ design: Design }>) {
  const { candidates, selected, saved, select, save, savedName, setName, name } = design;
  return (
    <>
      <VoiceDesignResults
        candidates={candidates}
        selected={selected}
        saved={saved}
        onSelect={select}
        disabled={save.isPending}
      />
      {selected && !savedName ? (
        <Field
          label="Voice name"
          hint="Saved voices appear under Your voices in Voice Studio and in the Voice Library."
        >
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              maxLength={VOICE_NAME_LIMIT}
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={save.isPending}
              required
            />
          )}
        </Field>
      ) : null}
      {savedName ? <Banner tone="success" title={`Saved “${savedName}” to Your voices`} /> : null}
      {save.error ? <FailureBanner error={save.error} title="Couldn’t save this voice" /> : null}
    </>
  );
}

function DesignActions({
  design,
  formId,
  ready,
  onClose,
}: Readonly<{ design: Design; formId: string; ready: boolean; onClose: () => void }>) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row">
      <div className="flex flex-wrap gap-2">
        <Button onClick={onClose} disabled={design.busy} className="max-sm:flex-1">
          {Object.keys(design.saved).length > 0 ? 'Done' : 'Close designer'}
        </Button>
        {design.candidates.length > 0 ? (
          <Button onClick={design.edit} disabled={design.busy} className="max-sm:flex-1">
            Edit description
          </Button>
        ) : null}
      </div>
      {design.candidates.length > 0 ? (
        <Button
          variant="primary"
          type="submit"
          form={formId}
          loading={design.save.isPending}
          disabled={!design.canSave}
        >
          Save voice
        </Button>
      ) : null}
      {ready && !design.completedId ? (
        <Button
          variant="primary"
          type="submit"
          form={formId}
          icon={<Sparkles size={16} />}
          loading={design.start.isPending}
          disabled={!design.canGenerate}
        >
          Generate voices
        </Button>
      ) : null}
    </div>
  );
}

export function VoiceDesignerDialog({
  engine,
  enginesLoading,
  onClose,
  onCloseAutoFocus,
}: Readonly<{
  engine: EngineInfo | undefined;
  enginesLoading: boolean;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}>) {
  const formId = useId();
  const design = useVoiceDesign();
  const [confirmClose, setConfirmClose] = useState(false);
  const ready = engine?.status === 'ready';
  const comparing = design.candidates.length > 0;
  const close = () => {
    if (design.busy) return;
    if (design.active) setConfirmClose(true);
    else onClose();
  };

  return (
    <>
      <Dialog
        open
        size="lg"
        title="Voice Designer"
        description="Describe a synthetic narrator, compare samples, then save a voice to use for reading."
        onOpenChange={close}
        onCloseAutoFocus={onCloseAutoFocus}
        footer={<DesignActions design={design} formId={formId} ready={ready} onClose={close} />}
      >
        {enginesLoading ? <StatusRegion>Checking Voice Designer setup…</StatusRegion> : null}
        {!ready && !design.job && !enginesLoading ? <DesignerSetup engine={engine} /> : null}
        {ready || design.job ? (
          <form
            id={formId}
            onSubmit={(event) => {
              event.preventDefault();
              if (comparing) design.saveSelected();
              else design.generate();
            }}
            className="flex flex-col gap-4"
          >
            {comparing ? (
              <ComparisonForm design={design} />
            ) : (
              <GenerationForm design={design} ready={ready} />
            )}
          </form>
        ) : null}
      </Dialog>
      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Stop generating voices?"
        description="Closing Voice Designer will cancel this generation."
        confirmLabel="Stop and close"
        cancelLabel="Keep generating"
        destructive={false}
        busy={design.cancel.isPending}
        onConfirm={() => {
          setConfirmClose(false);
          design.stopAndClose(onClose);
        }}
      />
    </>
  );
}
