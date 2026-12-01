// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Display and change local speech-engine device preferences.
 * Scope: Hardware summary, runtime state, CPU fallback details and user controls.
 * Does NOT belong: Configuring the OS or installing a GPU driver.
 */
import { describeError } from '@/api/client';
import { useEngineDevice, useSystem } from '@/api/queries';
import type { DevicePreference, EngineInfo, EnginePerformance, SystemInfo } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Banner, Skeleton, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
import { onThisComputer } from '@/features/lan/LanIndicator';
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
    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
      <dt className="font-medium">Processor</dt>
      <dd className="text-muted">
        {system.cpuModel ?? system.machine} · {system.cpuCores} logical cores
      </dd>
      <dt className="font-medium">Memory</dt>
      <dd className="text-muted">
        {formatBytes(system.memoryAvailableBytes)} available of{' '}
        {formatBytes(system.memoryTotalBytes)}
      </dd>
      <dt className="font-medium">Detected graphics</dt>
      {system.gpus.length ? (
        <dd className="text-muted">
          <ul>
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
    <div className="flex flex-wrap items-end gap-2">
      <Field
        label={`${engine.name} processing device`}
        hint="Applies when generating new speech. Previously generated audio can still play."
        error={save.isError ? describeError(save.error) : undefined}
        className="min-w-0 flex-1"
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
      {retry ? (
        <Button size="sm" loading={save.isPending} onClick={() => save.mutate(preference)}>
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
    <div className="grid min-w-0 gap-2 border-t border-line pt-3">
      <h4 className="font-medium">{engine.name}</h4>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted">Installed runtime</dt>
        <dd>{state.runtime ?? 'None installed'}</dd>
        <dt className="text-muted">Initialized device</dt>
        <dd>{state.initializedDevice?.toUpperCase() ?? 'Waiting for the engine'}</dd>
        <dt className="text-muted">Last synthesis</dt>
        <dd>{state.lastInferenceDevice?.toUpperCase() ?? 'No device recorded yet'}</dd>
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
      {state.accelerator ? (
        <AcceleratorPanel accelerator={state.accelerator} engineReady={engine.status === 'ready'} />
      ) : null}
    </div>
  );
}

export function PerformanceSettings({ engines }: Readonly<{ engines: EngineInfo[] }>) {
  const system = useSystem();
  return (
    <section
      aria-labelledby="performance-heading"
      className="mb-5 grid gap-3 rounded-[var(--radius-md)] border border-line p-4"
    >
      <h3 id="performance-heading" className="font-semibold">
        Performance & hardware acceleration
      </h3>
      {system.isPending ? <Skeleton className="h-8" /> : null}
      {system.isError ? <Banner tone="error">{describeError(system.error)}</Banner> : null}
      {system.data ? <HardwareInventory system={system.data} /> : null}
      {engines.flatMap((engine) =>
        engine.performance
          ? [<ProcessingStatus key={engine.id} engine={engine} state={engine.performance} />]
          : [],
      )}
    </section>
  );
}
