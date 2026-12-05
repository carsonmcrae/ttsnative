// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Test Voice Designer through the Voice Studio entry point.
 * Scope: Opt-in install, editable audition text, generation and cancellation, comparison,
 *   private playback, and a newly saved voice appearing in the normal profile list.
 * Does NOT belong: Model quality, server engine installation, or unrelated wizard routes.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineInfo, JobOut } from '@/api/types';
import { DESIGNER_ENGINE_ID, DESIGNER_ENGINE_LABEL } from '@/api/voiceDesignerQueries';
import { EnginePanel } from '@/features/engines/EngineSetup';
import {
  json,
  kokoro,
  mockApi,
  preferences,
  renderWithApp,
  voice,
  voiceProfile,
} from '@/test/render';
import { chatterbox, job } from '@/test/studio';
import VoiceStudioPage from './VoiceStudioPage';

const PATH = '/api/voice-designer/generations';
const ID = 'design-job';
const JOB = `/api/jobs/${ID}`;
const DESCRIPTION = '  A soft, composed narrator with a measured delivery.  ';
const AUDITION = '  The light beyond the valley looked warmer in the morning.  ';
const PREVIEW = `${PATH}/${ID}/candidates/first/audio`;
const candidates = [
  { id: 'first', previewUrl: PREVIEW },
  { id: 'second', previewUrl: `${PATH}/${ID}/candidates/second/audio` },
  { id: 'third', previewUrl: `${PATH}/${ID}/candidates/third/audio` },
];
const designJob = (status: JobOut['status'], message = 'Generating sample 1 of 2') => ({
  ...job(status, message),
  id: ID,
  kind: 'voice-design',
});

const designed = voiceProfile({
  name: 'Juniper',
  kind: 'designed',
  source: 'designed',
  consentedAt: null,
  engineId: DESIGNER_ENGINE_ID,
  stores: 'The synthetic audition sample and its passage.',
});

function designer(overrides: Partial<EngineInfo> = {}) {
  return kokoro({
    id: DESIGNER_ENGINE_ID,
    name: DESIGNER_ENGINE_LABEL,
    optional: true,
    supportsCloning: false,
    ...overrides,
  });
}

function server(routes: Record<string, unknown> = {}) {
  return mockApi({
    'GET /api/engines': [kokoro(), chatterbox(), designer()],
    'GET /api/preferences': preferences,
    'GET /api/voices': [voice()],
    'GET /api/voice-profiles': [],
    'GET /api/voice-sessions': [],
    [`POST ${PATH}`]: designJob('queued'),
    [`GET ${JOB}`]: designJob('succeeded'),
    [`GET ${PATH}/${ID}`]: { job: designJob('succeeded'), candidates },
    ...routes,
  });
}

function error(message: string) {
  return json({ error: { message, code: 'voice_design_problem' } }, 409);
}

async function openDesigner(user: UserEvent) {
  renderWithApp(<VoiceStudioPage />);
  await user.click(screen.getByRole('button', { name: 'Create voice' }));
  await user.click(screen.getByRole('button', { name: /^Voice Designer/ }));
  return within(await screen.findByRole('dialog', { name: 'Voice Designer' }));
}

async function generate(user: UserEvent, dialog: ReturnType<typeof within>) {
  const go = dialog.getByRole('button', { name: 'Generate voices' });
  expect(go).toBeDisabled();
  fireEvent.change(dialog.getByLabelText('Describe your voice'), {
    target: { value: DESCRIPTION },
  });
  const audition = dialog.getByLabelText('Audition passage');
  expect(audition).not.toHaveValue('');
  fireEvent.change(audition, { target: { value: 'too short' } });
  expect(go).toBeDisabled();
  fireEvent.change(audition, { target: { value: AUDITION } });
  await user.selectOptions(dialog.getByRole('combobox', { name: 'Voices to generate' }), '3');
  await user.click(go);
}

afterEach(() => vi.unstubAllGlobals());

describe('Voice Designer', () => {
  it('fills an editable prompt for English with a Russian accent', async () => {
    const { calls } = server();
    const user = userEvent.setup();
    const dialog = await openDesigner(user);
    await user.click(dialog.getByRole('button', { name: 'Fill Russian-accented English prompt' }));
    const description = dialog.getByLabelText<HTMLTextAreaElement>('Describe your voice');
    expect(description.value).toContain('fluent English with a clear, natural Russian accent');
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    await user.type(description, ' End with a gentle tone.');
    await user.click(dialog.getByRole('button', { name: 'Generate voices' }));
    expect(calls.find((call) => call.path === PATH && call.method === 'POST')?.body).toContain(
      'End with a gentle tone.',
    );
  });

  it('compares samples and saves a private voice, with an explicit name and confirmation', async () => {
    let saved = false;
    let attempts = 0;
    let preferencesOnServer = preferences;
    const { calls } = server({
      'GET /api/voice-profiles': () => (saved ? [designed] : []),
      'GET /api/preferences': () => preferencesOnServer,
      'PUT /api/preferences': (_url: URL, init: RequestInit) => {
        preferencesOnServer = JSON.parse(String(init.body)) as typeof preferences;
        return preferencesOnServer;
      },
      [`POST ${PATH}/${ID}/save`]: () => {
        if (++attempts === 1) return error('Could not save this candidate. Try again.');
        saved = true;
        return designed;
      },
    });
    const user = userEvent.setup();
    const dialog = await openDesigner(user);
    await generate(user, dialog);
    const first = await dialog.findByRole('radio', { name: 'Voice 1' });
    expect(dialog.getByText('Compare and choose a voice')).toHaveFocus();
    expect(dialog.getAllByRole('radio')).toHaveLength(3);
    expect(calls.find((call) => call.path === PATH && call.method === 'POST')?.body).toBe(
      JSON.stringify({ description: DESCRIPTION.trim(), text: AUDITION.trim(), count: 3 }),
    );
    fireEvent.submit(first.closest('form')!);
    expect(calls.some((call) => call.path.endsWith('/save'))).toBe(false);
    const play = dialog.getByRole('button', { name: 'Play voice 1' });
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error('blocked'));
    await user.click(play);
    expect(
      await dialog.findByText('Couldn’t play this sample. Try playing it again.'),
    ).toBeVisible();
    await user.click(play);
    await dialog.findByRole('button', { name: 'Stop voice 1' });
    const audio = () =>
      vi.mocked(HTMLMediaElement.prototype.play).mock.contexts.at(-1) as HTMLAudioElement;
    expect(audio()).toHaveAttribute('src', PREVIEW);
    const firstAudio = audio();
    await user.click(dialog.getByRole('button', { name: 'Play voice 2' }));
    await dialog.findByRole('button', { name: 'Stop voice 2' });
    expect(audio()).toBe(firstAudio);
    await user.click(first);
    expect(first).toBeChecked();
    const save = dialog.getByRole('button', { name: 'Save voice' });
    expect(save).toBeDisabled();
    await user.type(dialog.getByLabelText('Voice name'), ' Juniper ');
    await user.click(save);
    expect(await dialog.findByText('Could not save this candidate. Try again.')).toBeVisible();
    await user.click(save);
    await dialog.findByText('Saved “Juniper” to Your voices');
    expect(dialog.getByRole('button', { name: 'Save voice' })).toBeDisabled();
    expect(calls.filter((call) => call.path.endsWith('/save')).at(-1)?.body).toBe(
      JSON.stringify({ candidateId: 'first', name: 'Juniper' }),
    );
    await user.click(dialog.getByRole('button', { name: 'Done' }));
    const card = (await screen.findByRole('heading', { name: /Juniper/ })).closest('li')!;
    expect(screen.getByRole('button', { name: 'Create voice' })).toHaveFocus();
    expect(within(card).getByText('Designed')).toBeVisible();
    expect(within(card).queryByText(/Consent confirmed/)).not.toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Use for reading' })).toBeEnabled();
    await user.click(within(card).getByRole('button', { name: 'Play audition sample' }));
    expect(audio()).toHaveAttribute('src', `/api/voice-profiles/${designed.id}/reference`);
    await user.click(within(card).getByRole('button', { name: 'Use for reading' }));
    expect(await within(card).findByRole('button', { name: 'Used for reading' })).toBeDisabled();
    expect(preferencesOnServer.defaultVoiceId).toBe(designed.voiceId);
  });

  it('confirms the large optional download before any install request', async () => {
    const { calls } = server({
      'GET /api/engines': [
        kokoro(),
        designer({
          status: 'not_installed',
          installOptions: [
            {
              id: 'cuda',
              label: 'NVIDIA',
              description: 'CUDA',
              recommended: true,
              downloadBytes: 9_000_000_000,
              diskBytes: 12_000_000_000,
            },
          ],
        }),
      ],
      [`POST /api/engines/${DESIGNER_ENGINE_ID}/install`]: designJob('queued'),
    });
    const user = userEvent.setup();
    const dialog = await openDesigner(user);
    expect(dialog.queryByRole('button', { name: 'Generate voices' })).not.toBeInTheDocument();
    const install = dialog.getByRole('button', { name: /^Install Qwen Voice Designer/ });
    await user.click(install);
    let confirmation = within(
      await screen.findByRole('dialog', { name: 'Install Qwen Voice Designer?' }),
    );
    expect(confirmation.getByText(/This downloads about .+ of models and runtime/)).toBeVisible();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    await user.click(confirmation.getByRole('button', { name: 'Cancel' }));
    await user.click(install);
    confirmation = within(
      await screen.findByRole('dialog', { name: 'Install Qwen Voice Designer?' }),
    );
    await user.click(confirmation.getByRole('button', { name: 'Start download' }));
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.path.endsWith('/qwen-designer/install') && call.method === 'POST',
        ),
      ).toBe(true),
    );
  });

  it('can keep generating when asked to close or cancel a running job and edit the draft', async () => {
    let current = designJob('running');
    let attempts = 0;
    server({
      [`GET ${JOB}`]: () => current,
      [`POST ${JOB}/cancel`]: () => {
        if (++attempts === 1) return error('The cancel request failed.');
        current = designJob('canceled');
        return current;
      },
    });
    const user = userEvent.setup();
    const dialog = await openDesigner(user);
    await generate(user, dialog);
    await dialog.findByRole('progressbar', { name: 'Generating voices' });
    expect(dialog.getByLabelText('Describe your voice')).toBeDisabled();
    await user.click(dialog.getByRole('button', { name: 'Close designer' }));
    const confirm = within(await screen.findByRole('dialog', { name: 'Stop generating voices?' }));
    await user.click(confirm.getByRole('button', { name: 'Keep generating' }));
    await user.click(dialog.getByRole('button', { name: 'Cancel generation' }));
    expect(await dialog.findByText('The cancel request failed.')).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Cancel generation' }));
    expect(await dialog.findByText('Generation canceled')).toBeVisible();
    expect(dialog.getByLabelText('Describe your voice')).toBeEnabled();
  });

  it('stops a running job before closing the designer', async () => {
    const { calls } = server({
      [`GET ${JOB}`]: designJob('running'),
      [`POST ${JOB}/cancel`]: designJob('canceled'),
    });
    const user = userEvent.setup();
    const dialog = await openDesigner(user);
    await generate(user, dialog);
    await dialog.findByRole('progressbar', { name: 'Generating voices' });
    await user.keyboard('{Escape}');
    const confirm = within(await screen.findByRole('dialog', { name: 'Stop generating voices?' }));
    await user.click(confirm.getByRole('button', { name: 'Stop and close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls.some((call) => call.path === JOB + '/cancel' && call.method === 'POST')).toBe(
      true,
    );
  });

  it('recovers from request and polling errors and shows a failed job result', async () => {
    let starts = 0;
    let reads = 0;
    server({
      [`POST ${PATH}`]: () => (++starts === 1 ? error('The model is busy.') : designJob('queued')),
      [`GET ${JOB}`]: () =>
        ++reads === 1
          ? error('Progress is unavailable.')
          : designJob('failed', 'Model ran out of memory.'),
    });
    const user = userEvent.setup();
    const dialog = await openDesigner(user);
    await generate(user, dialog);
    expect(await dialog.findByText('The model is busy.')).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Generate voices' }));
    expect(await dialog.findByText('Progress is unavailable.')).toBeVisible();
    expect(dialog.getByRole('link', { name: 'Report on GitHub' })).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Retry progress check' }));
    expect(await dialog.findByText('Model ran out of memory.')).toBeVisible();
    expect(dialog.getByRole('button', { name: 'Generate voices' })).toBeEnabled();
  });

  it('can retry loading audition samples and go back to the identical description and passage', async () => {
    let complete!: (value: Response) => void;
    const response = new Promise<Response>((resolve) => (complete = resolve));
    let reads = 0;
    server({
      [`GET ${PATH}/${ID}`]: () => {
        reads += 1;
        if (reads === 1) return response;
        return { job: designJob('succeeded'), candidates: reads === 2 ? [] : candidates };
      },
    });
    const user = userEvent.setup();
    const dialog = await openDesigner(user);
    await generate(user, dialog);
    await dialog.findByText('Loading audition samples…');
    complete(error('The samples could not be loaded.'));
    await dialog.findByText('The samples could not be loaded.');
    await user.click(dialog.getByRole('button', { name: 'Retry samples' }));
    await waitFor(() =>
      expect(dialog.queryByText('The samples could not be loaded.')).not.toBeInTheDocument(),
    );
    expect(dialog.getByText('No audition samples available')).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Retry samples' }));
    await dialog.findByRole('radio', { name: 'Voice 1' });
    await user.click(dialog.getByRole('button', { name: 'Edit description' }));
    expect(dialog.getByLabelText('Audition passage')).toHaveValue(AUDITION);
    expect(dialog.getByLabelText('Describe your voice')).toHaveValue(DESCRIPTION);
  });

  it('opens engine settings if Voice Designer is unavailable', async () => {
    server({ 'GET /api/engines': [kokoro()] });
    const dialog = await openDesigner(userEvent.setup());
    expect(dialog.getByText('Voice Designer is unavailable')).toBeVisible();
    expect(dialog.getByRole('link', { name: 'Open engine settings' })).toHaveAttribute(
      'href',
      '/settings?engine=qwen-designer#engines',
    );
  });

  it('tells users that designed voices stay on the computer when removing the engine', async () => {
    server();
    const user = userEvent.setup();
    renderWithApp(<EnginePanel engine={designer()} />);
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Remove Qwen Voice Designer?' }),
    );
    expect(
      dialog.getByText(/Your designed voices, audition samples and documents are kept/),
    ).toBeVisible();
  });

  it('uses the matching ready engine for a saved voice and keeps deletion available without it', async () => {
    let release!: (engines: EngineInfo[]) => void;
    const loading = new Promise<EngineInfo[]>((resolve) => (release = resolve));
    let exists = true;
    server({
      'GET /api/engines': () => loading,
      'GET /api/voice-profiles': () => (exists ? [designed] : []),
      [`DELETE /api/voice-profiles/${designed.id}`]: () => {
        exists = false;
        return new Response(null, { status: 204 });
      },
    });
    const user = userEvent.setup();
    const dialog = await openDesigner(user);
    await dialog.findByText('Checking Voice Designer setup…');
    release([kokoro(), chatterbox(), designer({ status: 'not_installed', installOptions: [] })]);
    await user.click(await dialog.findByRole('button', { name: /^Install Qwen Voice Designer/ }));
    const setup = within(
      await screen.findByRole('dialog', { name: 'Install Qwen Voice Designer?' }),
    );
    expect(
      setup.getByText('This downloads models and a runtime for local voice design.'),
    ).toBeVisible();
    await user.click(setup.getByRole('button', { name: 'Cancel' }));
    await user.click(dialog.getByRole('button', { name: 'Close designer' }));
    expect(await screen.findByRole('button', { name: 'Use for reading' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Delete Juniper' }));
    const remove = within(
      await screen.findByRole('dialog', { name: /Permanently delete “Juniper”/ }),
    );
    expect(
      remove.getByText(/deletes the saved voice, its audition sample and cached audio/),
    ).toBeVisible();
    await user.click(remove.getByRole('button', { name: 'Delete voice' }));
    expect(
      await screen.findByText('The saved voice and its cached audio were removed.'),
    ).toBeVisible();
  });

  it('keeps the dialog open while a generation request is being queued', async () => {
    let release!: (queued: JobOut) => void;
    const response = new Promise<JobOut>((resolve) => (release = resolve));
    const { calls } = server({ [`POST ${PATH}`]: () => response });
    const user = userEvent.setup();
    const dialog = await openDesigner(user);
    const go = dialog.getByRole<HTMLButtonElement>('button', { name: 'Generate voices' });
    fireEvent.submit(go.form!);
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    await generate(user, dialog);
    await user.keyboard('{Escape}');
    expect(dialog.getByRole('button', { name: 'Close designer' })).toBeDisabled();
    release(designJob('queued'));
    expect(await dialog.findByRole('radio', { name: 'Voice 1' })).toBeVisible();
  });

  it('closes without sending a cancel request if generation finishes during confirmation', async () => {
    let status = designJob('running');
    const { calls } = server({ [`GET ${JOB}`]: () => status });
    const user = userEvent.setup();
    const dialog = await openDesigner(user);
    await generate(user, dialog);
    await dialog.findByRole('progressbar', { name: 'Generating voices' });
    await user.click(dialog.getByRole('button', { name: 'Close designer' }));
    const confirm = within(await screen.findByRole('dialog', { name: 'Stop generating voices?' }));
    status = designJob('succeeded');
    await waitFor(() => expect(calls.some((call) => call.path === PATH + '/' + ID)).toBe(true), {
      timeout: 3000,
    });
    await user.click(confirm.getByRole('button', { name: 'Stop and close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls.some((call) => call.path === JOB + '/cancel')).toBe(false);
  });

  it('ignores playback errors from an audition superseded by another voice', async () => {
    server();
    const user = userEvent.setup();
    const dialog = await openDesigner(user);
    await generate(user, dialog);
    let fail!: (error: Error) => void;
    vi.mocked(HTMLMediaElement.prototype.play).mockReturnValueOnce(
      new Promise<void>((_resolve, reject) => (fail = reject)),
    );
    await user.click(await dialog.findByRole('button', { name: 'Play voice 1' }));
    await user.click(dialog.getByRole('button', { name: 'Play voice 2' }));
    fail(new Error('The previous request was interrupted.'));
    expect(await dialog.findByRole('button', { name: 'Stop voice 2' })).toBeVisible();
    expect(
      dialog.queryByText('Couldn’t play this sample. Try playing it again.'),
    ).not.toBeInTheDocument();
  });
});
