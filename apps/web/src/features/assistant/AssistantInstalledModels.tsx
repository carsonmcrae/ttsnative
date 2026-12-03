// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Inspect and verify an installed local model before enabling the assistant.
 * Scope: Hardware-independent model capabilities, local verification, writing and app-action
 *   choices, and explicit removal consent.
 * Does NOT belong: Provider execution or deciding what an app tool is permitted to do.
 */
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useId, useState } from 'react';
import { api } from '@/api/client';
import type { components } from '@/api/schema.gen';
import { Button } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog } from '@/components/ui/Dialog';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { StatusRegion } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
import { reportError } from '@/lib/errorReports';
import { formatBytes } from '@/lib/format';
import type { AssistantProviderName, AssistantSetupStatus, useModelSetup } from './queries';

type Model = components['schemas']['LocalModel'];
type Verification = AssistantSetupStatus['verified'][number];
type SetupActions = ReturnType<typeof useModelSetup>;

function ModelCapabilities({ model }: Readonly<{ model: Model }>) {
  const capabilities = [
    { label: 'Chat', available: model.chat },
    { label: 'Streaming', available: model.streaming },
    { label: 'Structured output', available: model.structuredOutput },
    { label: 'Tool calling', available: model.toolCalling },
    { label: 'Reasoning output', available: model.thinking },
  ];

  return (
    <>
      <ul className="flex flex-wrap gap-2" aria-label="Reported capabilities">
        {capabilities
          .filter(({ available }) => available)
          .map(({ label }) => (
            <li key={label} className="rounded-full bg-surface-2 px-2 py-0.5">
              {label}
            </li>
          ))}
      </ul>
      <p>
        {model.contextTokens
          ? `Context window ${model.contextTokens.toLocaleString()} tokens`
          : 'Context window unavailable'}
      </p>
      {model.sizeBytes ? <p>Model size {formatBytes(model.sizeBytes)}</p> : null}
    </>
  );
}

function ModelDetails({
  model,
  provider,
}: Readonly<{ model: string; provider: AssistantProviderName }>) {
  const [show, setShow] = useState(false);
  const detailsId = useId();
  const details = useQuery({
    queryKey: ['local-assistant', 'setup', 'model', provider, model],
    queryFn: ({ signal }) =>
      api<Model>('/api/local-assistant/setup/model', {
        signal,
        query: provider === 'ollama' ? { model } : { model, provider },
      }),
    enabled: show,
    retry: false,
  });

  return (
    <div className="grid gap-2">
      <Button
        size="sm"
        variant="ghost"
        className="justify-self-start"
        aria-expanded={show}
        aria-controls={detailsId}
        onClick={() => setShow(!show)}
      >
        Model capabilities
      </Button>
      <div
        id={detailsId}
        hidden={!show}
        className="grid gap-1 rounded-lg border border-line p-3 text-xs text-muted"
      >
        {details.isPending ? <StatusRegion>Checking capabilities…</StatusRegion> : null}
        {details.isError ? (
          <div className="grid gap-2">
            <StatusRegion>Couldn’t check this model’s capabilities.</StatusRegion>
            <Button size="sm" className="justify-self-start" onClick={() => void details.refetch()}>
              Retry capability check
            </Button>
            <ErrorReference report={reportError(details.error, 'query')} />
          </div>
        ) : null}
        {details.data ? <ModelCapabilities model={details.data} /> : null}
      </div>
    </div>
  );
}

function ModelVerification({
  model,
  verification,
  verify,
  busy,
  onReady,
}: Readonly<{
  model: string;
  verification: Verification | undefined;
  verify: SetupActions['verify'];
  busy: boolean;
  onReady: (model: string, allowAppActions: boolean) => void;
}>) {
  const tested = verify.data?.model.name === model ? verify.data : undefined;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {verification ? (
          <>
            {verification.toolsVerified ? (
              <Button
                variant="primary"
                loading={busy}
                icon={<ArrowRight size={16} />}
                onClick={() => onReady(model, true)}
              >
                Enable app actions and chat
              </Button>
            ) : null}
            <Button loading={busy} onClick={() => onReady(model, false)}>
              Use for writing only
            </Button>
          </>
        ) : (
          <Button variant="primary" loading={verify.isPending} onClick={() => verify.mutate(model)}>
            Test this model
          </Button>
        )}
      </div>
      {verify.isPending ? (
        <StatusRegion>Testing a local reply and supported app actions…</StatusRegion>
      ) : null}
      {tested ? (
        <StatusRegion className="text-sm text-muted">
          {tested.message} · {(tested.responseMs / 1000).toFixed(1)} s
        </StatusRegion>
      ) : null}
      {verification ? (
        <p className="text-xs text-muted">
          {verification.toolsVerified
            ? 'App actions use a limited set of tools. Changes and navigation wait for your approval.'
            : 'This model can help with writing. It does not have verified access to app actions.'}
        </p>
      ) : null}
    </>
  );
}

export function AssistantInstalledModels({
  provider,
  models,
  verified,
  verify,
  remove,
  busy,
  onReady,
}: Readonly<{
  provider: AssistantProviderName;
  models: Model[];
  verified: Verification[];
  verify: SetupActions['verify'];
  remove: SetupActions['remove'];
  busy: boolean;
  onReady: (model: string, allowAppActions: boolean) => void;
}>) {
  const [choice, setChoice] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const model = models.find(({ name }) => name === choice) ?? models[0]!;
  const verification = verified.find((entry) => entry.model === model.name);

  return (
    <>
      <Field label="Installed model">
        {({ id }) => (
          <Select
            id={id}
            value={model.name}
            disabled={busy || verify.isPending || remove.isPending}
            onChange={(event) => {
              setChoice(event.target.value);
              verify.reset();
            }}
          >
            {models.map(({ name }) => (
              <option key={name}>{name}</option>
            ))}
          </Select>
        )}
      </Field>
      <ModelDetails model={model.name} provider={provider} />
      <ModelVerification
        model={model.name}
        verification={verification}
        verify={verify}
        busy={busy}
        onReady={onReady}
      />
      {provider === 'ollama' ? (
        <Button
          size="sm"
          disabled={busy || verify.isPending}
          loading={remove.isPending}
          className="justify-self-start"
          onClick={() => setRemoving(model.name)}
        >
          Remove model
        </Button>
      ) : (
        <p className="text-xs text-muted">
          Change or remove this model through your llama.cpp runtime.
        </p>
      )}
      {removing ? (
        <ConfirmDialog
          open
          onOpenChange={closeOnly(() => setRemoving(null))}
          title="Remove this local model?"
          description="This removes the model from Ollama. Other applications using the same Ollama installation will also lose access to it."
          confirmLabel="Remove model"
          onConfirm={() => {
            remove.mutate(removing);
            setRemoving(null);
          }}
        />
      ) : null}
    </>
  );
}
