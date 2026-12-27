// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Let the host owner connect a custom writing model to the assistant.
 * Scope: Endpoint, model and optional API key, connection test, activation and removal.
 * Does NOT belong: Direct calls from the browser to an inference provider.
 */
import { type SubmitEvent, useRef, useState } from 'react';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { type AssistantModelCheck, useCustomModelConnection } from './queries';

function formText(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

export function AssistantCustomModelSetup({
  busy,
  onReady,
}: Readonly<{ busy: boolean; onReady: (model: string, revision: string) => void }>) {
  const { connection, save, test, disconnect } = useCustomModelConnection();
  const secret = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [check, setCheck] = useState<AssistantModelCheck | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [keyCleared, setKeyCleared] = useState(false);
  const [formVersion, setFormVersion] = useState(0);
  const saved = connection.data;
  const revision = check?.model.digest;
  const customRevision = saved?.revision ?? null;
  const keyConnection =
    saved?.hasKey && saved.baseUrl && saved.model
      ? { baseUrl: saved.baseUrl, model: saved.model }
      : null;

  async function checkConnection(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const baseUrl = formText(data, 'baseUrl');
    const model = formText(data, 'model');
    const keyInput = secret.current!;
    const apiKey = keyInput.value.trim();
    keyInput.value = '';
    setCheck(null);
    setKeyCleared(false);
    if (!baseUrl || !model) {
      setError(new Error('Enter an API base URL and model ID.'));
      return;
    }
    setError(null);
    setPending(true);
    try {
      setCheck(await test({ baseUrl, model, customRevision, ...(apiKey ? { apiKey } : {}) }));
    } catch (error_) {
      setError(error_);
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
      setKeyCleared(false);
      setFormVersion((version) => version + 1);
    } catch (error_) {
      setError(error_);
    } finally {
      setPending(false);
    }
  }

  async function clearKey(target: { baseUrl: string; model: string }) {
    secret.current!.value = '';
    setError(null);
    setPending(true);
    try {
      await save({ ...target, apiKey: '', customRevision });
      setCheck(null);
      setKeyCleared(true);
    } catch (error_) {
      setError(error_);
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
              ? 'Leave blank to keep the saved key for this URL.'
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
          Testing saves the connection and sends a sample writing prompt to the API base URL above.
          The endpoint receives the API key if one is set.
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
          {keyConnection ? (
            <Button size="sm" variant="ghost" onClick={() => void clearKey(keyConnection)}>
              Clear saved key
            </Button>
          ) : null}
        </div>
        {check ? <StatusRegion>{check.message}</StatusRegion> : null}
        {keyCleared ? (
          <StatusRegion>API key cleared. Test the connection again.</StatusRegion>
        ) : null}
        {error ? <Banner tone="error" title={describeError(error)} /> : null}
      </fieldset>
    </form>
  );
}
