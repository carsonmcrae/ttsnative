// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Let the host owner connect a custom writing model to the assistant.
 * Scope: Endpoint, model and optional API key, connection test, activation and removal.
 * Does NOT belong: Direct calls from the browser to an inference provider.
 */
import { type FormEvent, useRef, useState } from 'react';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { type AssistantModelCheck, useCustomModelConnection } from './queries';

export function AssistantCustomModelSetup({
  busy,
  onReady,
}: Readonly<{ busy: boolean; onReady: (model: string, revision: string) => void }>) {
  const { connection, test, disconnect } = useCustomModelConnection();
  const secret = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [check, setCheck] = useState<AssistantModelCheck | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [formVersion, setFormVersion] = useState(0);
  const saved = connection.data;
  const revision = check?.model.digest;

  async function checkConnection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const baseUrl = String(data.get('baseUrl')).trim();
    const model = String(data.get('model')).trim();
    const apiKey = secret.current?.value.trim();
    if (secret.current) secret.current.value = '';
    setCheck(null);
    setError(null);
    setPending(true);
    try {
      setCheck(await test({ baseUrl, model, ...(apiKey ? { apiKey } : {}) }));
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  async function removeConnection() {
    setError(null);
    setPending(true);
    try {
      await disconnect();
      setCheck(null);
      setFormVersion((version) => version + 1);
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  if (!saved) {
    return connection.error ? (
      <div className="grid gap-2 p-4">
        <Banner tone="error" title={describeError(connection.error)} />
        <Button size="sm" onClick={() => void connection.refetch()}>
          Retry connection settings
        </Button>
      </div>
    ) : (
      <StatusRegion className="p-4">Loading connection settings…</StatusRegion>
    );
  }

  return (
    <form
      key={formVersion}
      className="p-4"
      onSubmit={(event) => void checkConnection(event)}
      onInput={() => setCheck(null)}
    >
      <fieldset className="grid gap-3" disabled={pending || busy}>
        <Field
          label="API base URL"
          hint="Use an OpenAI-compatible API base. Use HTTPS for a hosted model."
        >
          {({ id, describedBy }) => (
            <Input
              id={id}
              name="baseUrl"
              type="url"
              autoComplete="off"
              aria-describedby={describedBy}
              defaultValue={saved.baseUrl ?? ''}
              placeholder="http://127.0.0.1:1234/v1"
              maxLength={400}
              required
            />
          )}
        </Field>
        <Field label="Model ID">
          {({ id }) => (
            <Input id={id} name="model" defaultValue={saved.model ?? ''} maxLength={160} required />
          )}
        </Field>
        <Field
          label="API key"
          hint={
            saved.hasKey
              ? 'Leave blank to keep the key for this URL. Disconnect to remove it.'
              : 'Optional. The key is stored on this computer.'
          }
        >
          {({ id, describedBy }) => (
            <Input
              id={id}
              ref={secret}
              type="password"
              autoComplete="new-password"
              aria-describedby={describedBy}
              maxLength={4000}
            />
          )}
        </Field>
        <p className="text-xs text-muted">
          Testing saves the connection and sends a sample prompt. When you use the model, this
          endpoint receives your prompts, recent chat and any excerpt you add.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            type="submit"
            loading={pending}
            variant={check ? 'secondary' : 'primary'}
          >
            Test connection
          </Button>
          {check && revision ? (
            <Button size="sm" variant="primary" onClick={() => onReady(check.model.name, revision)}>
              Use model
            </Button>
          ) : null}
          {saved.baseUrl ? (
            <Button size="sm" variant="ghost" onClick={() => void removeConnection()}>
              Disconnect
            </Button>
          ) : null}
        </div>
        {check ? <StatusRegion>{check.message}</StatusRegion> : null}
        {error ? <Banner tone="error" title={describeError(error)} /> : null}
      </fieldset>
    </form>
  );
}
