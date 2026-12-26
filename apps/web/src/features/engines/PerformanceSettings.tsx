// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Display and change local speech-engine device preferences.
 * Scope: Hardware summary, runtime state, CPU fallback details and user controls.
 * Does NOT belong: Configuring the OS or installing a GPU driver.
 */
import { IdleSetting } from './Startup';
import { Cpu, Gauge, MemoryStick, Monitor } from 'lucide-react';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { describeError } from '@/api/client';
import { useEngineDevice, useSystem } from '@/api/queries';
import type { DevicePreference, EngineInfo, EnginePerformance, SystemInfo } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { Banner, Skeleton, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { reportError } from '@/lib/errorReports';
import { formatBytes } from '@/lib/format';
import { AcceleratorPanel } from './AcceleratorPanel';

const modes: Record<DevicePreference, string> = {
  auto: 'Automatic (recommended)',
  cpu: 'CPU only',
  gpu: 'Prefer GPU, allow CPU fallback',
  cuda: 'Advanced · Require NVIDIA CUDA',
};
const modeOptions = Object.entries(modes) as [DevicePreference, string][];

function HardwareInventory({ system }: Readonly<{ system: SystemInfo }>) {
  return (
    <dl className="divide-y divide-line rounded-[var(--radius-md)] border border-line bg-surface px-3 text-sm">
      <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
        <dt className="flex items-center gap-2 font-medium">
          <Cpu size={16} aria-hidden="true" className="text-muted" /> Processor
        </dt>
        <dd className="text-muted">
          {system.cpuModel ?? system.machine} · {system.cpuCores} logical cores
        </dd>
      </div>
      <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
        <dt className="flex items-center gap-2 font-medium">
          <MemoryStick size={16} aria-hidden="true" className="text-muted" /> Memory
        </dt>
        <dd className="text-muted">
          {formatBytes(system.memoryAvailableBytes)} available of{' '}
          {formatBytes(system.memoryTotalBytes)}
        </dd>
      </div>
      <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
        <dt className="flex items-center gap-2 font-medium">
          <Monitor size={16} aria-hidden="true" className="text-muted" /> Graphics
        </dt>
        {system.gpus.length ? (
          <dd className="text-muted">
            <ul className="space-y-1">
              {system.gpus.map((gpu, index) => (
                <li key={`${gpu.vendor}-${index}`}>
                  {gpu.name}
                  {gpu.memoryMb === null ? '' : ` · ${formatBytes(gpu.memoryMb * 1_048_576)} VRAM`}
                  {gpu.availableMemoryMb == null
                    ? ''
                    : ` · ${formatBytes(gpu.availableMemoryMb * 1_048_576)} available`}
                </li>
              ))}
            </ul>
          </dd>
        ) : (
          <dd className="text-muted">None detected</dd>
        )}
      </div>
    </dl>
  );
}

function DeviceChoice({
  engine,
  preference,
  retry,
}: Readonly<{ engine: EngineInfo; preference: DevicePreference; retry: boolean }>) {
  const save = useEngineDevice(engine.id);
  if (!onThisComputer())
    return <p className="text-sm text-muted">Change this on the computer running TTSNative.</p>;
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
      <Field
        label={`${engine.name} processing device`}
        hint="Applies when generating new speech. Previously generated audio can still play."
        error={save.isError ? describeError(save.error) : undefined}
        className="w-full max-w-[27rem] min-w-0"
      >
        {({ id, describedBy, invalid }) => (
          <Select
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            disabled={save.isPending || engine.status === 'installing'}
            value={save.isPending ? save.variables : preference}
            onChange={(event) => save.mutate(event.target.value as DevicePreference)}
          >
            {modeOptions.map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {save.isError ? (
        <div className="w-full">
          <ErrorReference report={reportError(save.error, 'mutation')} />
        </div>
      ) : null}
      {retry ? (
        <Button
          className="sm:mt-6"
          size="sm"
          loading={save.isPending}
          onClick={() => save.mutate(preference)}
        >
          Retry on next generation
        </Button>
      ) : null}
      {save.isPending ? (
        <StatusRegion className="w-full text-sm text-muted">
          Saving processing preference…
        </StatusRegion>
      ) : null}
    </div>
  );
}

function ProcessingStatus({
  engine,
  state,
}: Readonly<{ engine: EngineInfo; state: EnginePerformance }>) {
  return (
    <div className="grid min-w-0 gap-3 border-t border-line pt-4">
      <h4 className="font-semibold">{engine.name}</h4>
      <dl className="grid gap-3 text-sm sm:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <dt className="text-muted">Installed runtime</dt>
          <dd className="mt-0.5 font-medium">{state.runtime ?? 'None installed'}</dd>
        </div>
        <div>
          <dt className="text-muted">Initialized device</dt>
          <dd className="mt-0.5 font-medium">
            {state.initializedDevice?.toUpperCase() ?? 'Waiting for the engine'}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Last synthesis</dt>
          <dd className="mt-0.5 font-medium">
            {state.lastInferenceDevice?.toUpperCase() ?? 'No device recorded yet'}
          </dd>
        </div>
      </dl>
      <p className="text-sm text-muted">{state.recommendation}</p>
      {state.notice ? <Banner tone="warning">{state.notice}</Banner> : null}
      {state.diagnosticCode ? (
        <details className="text-sm text-muted">
          <summary className="cursor-pointer">Technical details</summary>
          <code>{state.diagnosticCode}</code>
        </details>
      ) : null}
      {state.preference ? (
        <DeviceChoice
          engine={engine}
          preference={state.preference}
          retry={Boolean(state.diagnosticCode)}
        />
      ) : null}
      {engine.id === 'chatterbox' && engine.status === 'ready' && onThisComputer() ? (
        <IdleSetting />
      ) : null}
      {state.accelerator ? (
        <AcceleratorPanel accelerator={state.accelerator} engineReady={engine.status === 'ready'} />
      ) : null}
    </div>
  );
}

export function PerformanceSettings({ engines }: Readonly<{ engines: EngineInfo[] }>) {
  const system = useSystem();
  return (
    <section aria-labelledby="performance-heading" className="mb-6 grid gap-4">
      <h3 id="performance-heading" className="flex items-center gap-2 font-semibold">
        <Gauge size={18} aria-hidden="true" className="text-accent" />
        Performance & hardware acceleration
      </h3>
      {system.isPending ? <Skeleton className="h-8" /> : null}
      {system.isError ? <FailureBanner error={system.error} /> : null}
      {system.data ? <HardwareInventory system={system.data} /> : null}
      {engines.flatMap((engine) =>
        engine.performance
          ? [<ProcessingStatus key={engine.id} engine={engine} state={engine.performance} />]
          : [],
      )}
    </section>
  );
}
