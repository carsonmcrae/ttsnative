// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Review optional Windows Setup selections and offer the same packs in Settings.
 * Scope: Checked components and the existing consent, compatibility, and install controls.
 * Does NOT belong: Automatically downloading any model or other component.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, describeError } from '@/api/client';
import { useEngines } from '@/api/queries';
import type { components } from '@/api/schema.gen';
import type { EngineInfo } from '@/api/types';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Banner } from '@/components/ui/Feedback';
import { Section } from '@/components/ui/Layout';
import { AcceleratorPanel } from '@/features/engines/AcceleratorPanel';
import { EnginePanel } from '@/features/engines/EngineSetup';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { formatBytes } from '@/lib/format';

type Selection = components['schemas']['SetupComponents'];
type Component = Selection['selected'][number];

const ENDPOINT = '/api/setup/components';
const KEY = ['optional-setup'] as const;
const OPTIONS: ReadonlyArray<{ id: Component; title: string; detail: string }> = [
  { id: 'piper', title: 'Extra Piper voices', detail: 'Add more local reading voices.' },
  {
    id: 'chatterbox',
    title: 'Voice cloning',
    detail: 'Make a voice from a recording you have permission to use.',
  },
  {
    id: 'qwen-designer',
    title: 'Voice Designer',
    detail: 'Describe an original voice on compatible NVIDIA hardware.',
  },
  {
    id: 'kokoro-cuda',
    title: 'NVIDIA acceleration',
    detail: 'Speed up built-in voice generation when your GPU supports it.',
  },
  {
    id: 'local-assistant',
    title: 'Local writing assistant',
    detail: 'Use an independently installed Ollama runtime to draft and edit on this computer.',
  },
];

function useSetupSelection() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => api<Selection>(ENDPOINT),
    enabled: onThisComputer(),
    staleTime: Infinity,
    retry: false,
  });
}

function useAcknowledgeSetup() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: () => api<Selection>(ENDPOINT, { method: 'DELETE' }),
    onSuccess: (selection) => cache.setQueryData(KEY, selection),
  });
}

export function OptionalSetupNotice() {
  const selection = useSetupSelection();
  if (!selection.data?.selected.length) return null;
  return (
    <div className="px-3 pt-3">
      <Banner tone="info" title="Review your optional components">
        <Link to="/settings#optional-components" className={buttonClasses('secondary', 'sm')}>
          Review selected components
        </Link>
      </Banner>
    </div>
  );
}

function estimate(id: Component, engines: readonly EngineInfo[]) {
  if (id === 'local-assistant') return 'Requires a separate local Ollama install.';
  if (id === 'kokoro-cuda') {
    const pack = engines.find((engine) => engine.id === 'kokoro')?.performance?.accelerator;
    return pack?.downloadBytes
      ? formatBytes(pack.downloadBytes) + ' download'
      : 'Hardware check required.';
  }
  const engine = engines.find((item) => item.id === id);
  const chosen =
    engine?.installOptions.find((option) => option.recommended) ?? engine?.installOptions[0];
  return chosen ? formatBytes(chosen.downloadBytes) + ' download' : undefined;
}

function ComponentControls({ id, engines }: Readonly<{ id: Component; engines: EngineInfo[] }>) {
  if (id === 'local-assistant') {
    return (
      <Link
        to="/settings?assistant=setup#local-assistant"
        className={buttonClasses('secondary') + ' justify-self-start'}
      >
        Set up the local writing assistant
      </Link>
    );
  }
  const engine = engines.find((item) => item.id === (id === 'kokoro-cuda' ? 'kokoro' : id));
  const accelerator = engine?.performance?.accelerator;
  if (id === 'kokoro-cuda' && engine && accelerator) {
    return <AcceleratorPanel accelerator={accelerator} engineReady={engine.status === 'ready'} />;
  }
  if (id !== 'kokoro-cuda' && engine) return <EnginePanel engine={engine} />;
  return <p className="text-sm text-muted">This component isn’t available on this computer.</p>;
}

function ComponentChoices({ initial }: Readonly<{ initial: Component[] }>) {
  const engines = useEngines();
  const acknowledge = useAcknowledgeSetup();
  const [selected, setSelected] = useState(initial);
  const [review, setReview] = useState(false);
  const available = engines.data ?? [];
  return (
    <div className="grid gap-4">
      <div className="divide-y divide-line rounded-xl border border-line">
        {OPTIONS.map(({ id, title, detail }) => {
          const bytes = estimate(id, available);
          return (
            <label key={id} className="flex cursor-pointer items-start gap-3 px-3 py-2.5">
              <input
                type="checkbox"
                checked={selected.includes(id)}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setSelected((previous) =>
                    checked ? [...previous, id] : previous.filter((entry) => entry !== id),
                  );
                  setReview(false);
                }}
                className="mt-1 size-4 accent-accent"
              />
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">{title}</span>
                <span className="text-xs text-muted">{detail}</span>
                {bytes ? <span className="text-xs text-muted">{bytes}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={!selected.length} onClick={() => setReview(true)}>
          Review downloads
        </Button>
        {initial.length ? (
          <Button loading={acknowledge.isPending} onClick={() => acknowledge.mutate()}>
            Dismiss setup choices
          </Button>
        ) : null}
      </div>
      {acknowledge.error ? <Banner tone="error" title={describeError(acknowledge.error)} /> : null}
      {review ? (
        <section className="grid gap-3" aria-label="Selected component setup">
          {selected.map((id) => (
            <ComponentControls key={id} id={id} engines={available} />
          ))}
        </section>
      ) : null}
    </div>
  );
}

export function OptionalComponentsSection() {
  const selection = useSetupSelection();
  return (
    <Section
      title="Optional components"
      description="Add voices and writing tools when you want them. The built-in reader works offline."
    >
      {onThisComputer() ? (
        selection.isPending ? (
          <p className="text-sm text-muted">Loading choices…</p>
        ) : (
          <ComponentChoices
            key={selection.data?.selected.join(',') ?? ''}
            initial={selection.data?.selected ?? []}
          />
        )
      ) : (
        <p className="text-sm text-muted">
          Manage optional components on the computer running TTSNative.
        </p>
      )}
    </Section>
  );
}
