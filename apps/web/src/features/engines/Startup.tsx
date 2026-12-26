// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Explain cold speech starts and let the host keep Chatterbox warm longer.
 * Scope: Observe model verification and loading while waiting for audio, and save idle time.
 * Does NOT belong: Guessing download progress or changing device selection.
 */
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { api } from '@/api/client';
import type { components } from '@/api/schema.gen';
import { Field, Select } from '@/components/ui/Field';
import { StatusRegion } from '@/components/ui/Feedback';
import { RetryFailure } from '@/components/ui/RecoverableError';

type Startup = components['schemas']['ChatterboxStartup'];
const endpoint = '/api/engines/chatterbox/startup';
const queryKey = [endpoint];
const queryFn = ({ signal }: { signal: AbortSignal }) =>
  api<Startup>(endpoint, { signal, timeoutMs: 5000 });
const phaseText = {
  verifying: 'Verifying Chatterbox model files…',
  loading: 'Loading the Chatterbox model…',
  idle: 'Preparing Chatterbox audio…',
  ready: 'Generating Chatterbox audio…',
};

function ChatterboxWait() {
  const status = useQuery({
    queryKey,
    queryFn,
    meta: { quiet: true },
    retry: false,
    refetchInterval: 2000,
    gcTime: 0,
  });
  return (
    <span>{status.isError || !status.data ? phaseText.idle : phaseText[status.data.phase]}</span>
  );
}

export function SpeechWait({ engineId }: Readonly<{ engineId: string | undefined }>) {
  const [start] = useState(Date.now);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [start]);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-muted">
      <LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />
      <StatusRegion>
        {engineId === 'chatterbox' ? <ChatterboxWait /> : <span>Preparing audio…</span>}
      </StatusRegion>
      <span aria-hidden="true" className="tabular-nums">
        {elapsed}s
      </span>
      {elapsed >= 10 && engineId === 'chatterbox' ? (
        <span>Starting after a break can take a few minutes.</span>
      ) : null}
    </div>
  );
}

export function IdleSetting() {
  const client = useQueryClient();
  const status = useQuery({ queryKey, queryFn });
  const save = useMutation({
    mutationFn: (idle: Startup['idle']) =>
      api<Startup>(endpoint, { method: 'PUT', json: { idle }, timeoutMs: 15000 }),
    onSuccess: async (result) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, result);
    },
  });
  if (status.isError)
    return <RetryFailure error={status.error} retry={() => void status.refetch()} />;
  if (!status.data) return <StatusRegion>Loading Chatterbox settings…</StatusRegion>;
  return (
    <div className="grid gap-2">
      <Field
        label="Keep Chatterbox loaded after use"
        hint="Longer waits before unloading reduce cold starts but hold RAM or GPU memory. Files are verified on every cold start."
      >
        {({ id, describedBy }) => (
          <Select
            id={id}
            aria-describedby={describedBy}
            disabled={save.isPending}
            value={save.isPending ? save.variables : status.data.idle}
            onChange={(event) => save.mutate(event.target.value as Startup['idle'])}
          >
            <option value="default">System default (normally 10 minutes)</option>
            <option value="30">30 minutes</option>
            <option value="60">1 hour</option>
          </Select>
        )}
      </Field>
      {save.isPending ? <StatusRegion>Saving idle time…</StatusRegion> : null}
      {save.isError ? (
        <RetryFailure error={save.error} retry={() => save.mutate(save.variables)} />
      ) : null}
    </div>
  );
}
