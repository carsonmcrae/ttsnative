// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check model management inside the optional setup wizard.
 * Scope: Runtime guidance, installed capability reports, model removal and download recovery.
 * Does NOT belong: Live Ollama transport or assistant tool invocation.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { JobOut } from '@/api/types';
import { anotherModel, model, runtimeSetup } from '@/test/assistant';
import { json, mockApi, renderWithApp } from '@/test/render';
import { AssistantSetup } from './AssistantSetup';
import type { AssistantSetupStatus } from './queries';

type Model = NonNullable<AssistantSetupStatus['runtime']['models']>[number];
type RuntimeState = AssistantSetupStatus['runtime']['state'];
const SETUP = '/api/local-assistant/setup';
const offer = runtimeSetup().recommendations[0]!;
const localModel = (name: string, changes: Partial<Model> = {}): Model => ({
  name,
  chat: true,
  streaming: true,
  structuredOutput: false,
  thinking: false,
  toolCalling: false,
  ...changes,
});

function show(
  state: RuntimeState,
  models?: Model[],
  toolsVerified = false,
  changes: Partial<AssistantSetupStatus> = {},
) {
  const refresh = vi.fn();
  const onReady = vi.fn();
  const setup: AssistantSetupStatus = {
    ...runtimeSetup(
      state,
      models?.map(({ name }) => name),
      Boolean(models?.length),
      toolsVerified,
    ),
    runtime: { provider: 'ollama', state, ...(models ? { models } : {}) },
    ...changes,
  };
  renderWithApp(<AssistantSetup setup={setup} refresh={refresh} busy={false} onReady={onReady} />);
  return { refresh, onReady, user: userEvent.setup() };
}

it.each([
  ['not_running', 'Open it from the Start menu'],
  ['needs_update', 'Install or update Ollama using its official Windows installer'],
  ['network_exposed', 'Ollama’s local network setting couldn’t be verified'],
] as const)('explains the %s runtime state and retries detection', async (state, instruction) => {
  mockApi({});
  const { refresh, user } = show(state);
  expect(screen.getByText(instruction, { exact: false })).toBeVisible();
  const link = screen.queryByRole('link');
  if (state === 'needs_update')
    expect(link).toHaveAttribute('href', 'https://ollama.com/download/OllamaSetup.exe');
  else expect(link).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Check again' }));
  expect(refresh).toHaveBeenCalledOnce();
});

it('explains how to restart the runtime once the owner authorizes a privacy change', async () => {
  const { calls } = mockApi({
    ['POST ' + SETUP + '/privacy']: new Response(null, { status: 204 }),
  });
  const { user } = show('cloud_enabled');
  const request = screen.getByRole('button', { name: 'Use Ollama locally only' });
  const consent = () =>
    within(screen.getByRole('dialog', { name: 'Turn off Ollama cloud features?' }));
  await user.click(request);
  await user.click(consent().getByRole('button', { name: 'Cancel' }));
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  await user.click(request);
  await user.click(consent().getByRole('button', { name: 'Turn off cloud features' }));
  expect(await screen.findByText(/Quit Ollama from the system tray/)).toBeVisible();
  expect(calls.find(({ method }) => method === 'POST')?.body).toBe('{"confirm":true}');
});

it('looks up capabilities for the selected model and leaves provider claims separate from app verification', async () => {
  let unavailable = true;
  const { calls } = mockApi({
    ['GET ' + SETUP + '/model']: (url: URL) => {
      const name = url.searchParams.get('model');
      if (name === model) {
        return unavailable
          ? json({ error: { code: 'unavailable', message: 'Retry' } }, 503)
          : localModel(model);
      }
      return localModel(anotherModel, {
        contextTokens: 32768,
        structuredOutput: true,
        toolCalling: true,
        sizeBytes: 2000000000,
      });
    },
  });
  const { user } = show('ready', [localModel(model), localModel(anotherModel)]);
  const details = screen.getByRole('button', { name: 'Model capabilities' });
  expect(calls.filter(({ path }) => path.endsWith('/setup/model'))).toHaveLength(0);
  await user.click(details);
  unavailable = false;
  await user.click(await screen.findByRole('button', { name: 'Retry capability check' }));
  expect(await screen.findByText('Context window unavailable')).toBeVisible();
  await user.selectOptions(screen.getByLabelText('Installed model'), anotherModel);
  expect(await screen.findByText('Tool calling')).toBeVisible();
  expect(screen.getByText('Structured output')).toBeVisible();
  expect(screen.getByText(/Context window 32[,\s]768 tokens/)).toBeVisible();
  expect(screen.getByText(/Model size/)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Enable app actions and chat' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Use for writing only' })).toBeVisible();
  await user.click(details);
  expect(screen.getByText('Tool calling')).not.toBeVisible();
});

it('grants verified app actions only after a choice and removes only the explicitly confirmed model', async () => {
  const { calls } = mockApi({
    ['DELETE ' + SETUP + '/model']: new Response(null, { status: 204 }),
  });
  const { user, onReady } = show('ready', [localModel(model), localModel(anotherModel)], true);
  await user.click(screen.getByRole('button', { name: 'Enable app actions and chat' }));
  expect(onReady).toHaveBeenCalledWith(model, true);
  await user.selectOptions(screen.getByLabelText('Installed model'), anotherModel);
  await user.click(screen.getByRole('button', { name: 'Use for writing only' }));
  expect(onReady).toHaveBeenCalledWith(anotherModel, false);
  const remove = screen.getByRole('button', { name: 'Remove model' });
  await user.click(remove);
  const consent = () => within(screen.getByRole('dialog', { name: 'Remove this local model?' }));
  await user.click(consent().getByRole('button', { name: 'Cancel' }));
  expect(calls.some(({ method }) => method === 'DELETE')).toBe(false);
  await user.click(remove);
  await user.click(consent().getByRole('button', { name: 'Remove model' }));
  await waitFor(() =>
    expect(calls.find(({ method }) => method === 'DELETE')?.body).toBe(
      JSON.stringify({ model: anotherModel, confirm: true }),
    ),
  );
});

function modelDownload(id: string, status: JobOut['status'], message: string): JobOut {
  return {
    id,
    status,
    message,
    kind: 'assistant-model',
    progress: 0.4,
    createdAt: '2026-12-02',
    updatedAt: '2026-12-02',
    errorCode: null,
    payload: {},
    result: null,
  };
}

it('keeps model selection stable while its verification is pending', async () => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  mockApi({
    ['POST ' + SETUP + '/verify']: async () => {
      await pending;
      return {
        model: localModel(model),
        responseMs: 1200,
        toolsVerified: false,
        message: 'Local response received.',
      };
    },
  });
  const { user, onReady } = show('ready', [localModel(model), localModel(anotherModel)], false, {
    verified: [],
  });
  const selection = screen.getByLabelText('Installed model');
  await user.click(screen.getByRole('button', { name: 'Test this model' }));
  expect(await screen.findByText(/Testing a local reply/)).toBeVisible();
  expect(selection).toBeDisabled();
  expect(selection).toHaveValue(model);
  finish();
  expect(await screen.findByText(/Local response received.*1\.2 s/)).toBeVisible();
  expect(selection).toBeEnabled();
  expect(onReady).not.toHaveBeenCalled();
});

it('displays an active job, cancels only on request and enables retry after an interrupted download', async () => {
  let downloads = 0;
  const running = modelDownload('model-job', 'running', 'Downloading model layers');
  const interrupted = modelDownload('retry-job', 'interrupted', 'Model download was interrupted.');
  const saved = modelDownload('saved-job', 'succeeded', 'Installed.');
  const { calls } = mockApi({
    ['POST ' + SETUP + '/download']: () => [running, interrupted, saved][downloads++],
    'GET /api/jobs/model-job': running,
    'POST /api/jobs/model-job/cancel': { ...running, status: 'canceled' },
    'GET /api/jobs/retry-job': interrupted,
    'GET /api/jobs/saved-job': saved,
  });
  const { refresh, user } = show('ready', undefined, false, {
    recommendations: [{ ...offer, recommended: false }],
  });
  const review = screen.getByRole('button', { name: 'Review download' });
  const consent = () =>
    within(screen.getByRole('dialog', { name: 'Download ' + offer.label + '?' }));
  async function startDownload() {
    await user.click(review);
    await user.click(consent().getByRole('button', { name: 'Start download' }));
  }

  expect(screen.queryByText('Suggested for this PC')).not.toBeInTheDocument();
  await user.click(review);
  await user.click(consent().getByRole('button', { name: 'Cancel' }));
  expect(downloads).toBe(0);
  await startDownload();
  const progress = await screen.findByRole('progressbar', { name: 'Assistant model download' });
  expect(progress).toBeVisible();
  expect(review).toBeDisabled();
  expect(calls.filter(({ path }) => path.endsWith('/cancel'))).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByText(/Download canceled/)).toBeVisible();
  expect(review).toBeEnabled();
  expect(refresh).toHaveBeenCalled();
  await startDownload();
  expect(await screen.findByText('Model download was interrupted.')).toBeVisible();
  expect(review).toBeEnabled();
  await startDownload();
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(3));
  expect(screen.queryByText('Model download was interrupted.')).not.toBeInTheDocument();
});
