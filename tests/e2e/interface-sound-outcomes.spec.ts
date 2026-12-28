// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify honest interface feedback against real and selectively refused requests.
 * Scope: Mixed file uploads, refused document deletion, and observed export job transitions.
 * Does NOT belong: Human listening or full narration release acceptance.
 */
import { expect, test } from '@playwright/test';
import { interfaceSoundMode, playedCues, previewCue, watchCues } from './interface-sound-probe';
import type { JobOut } from '../../apps/web/src/api/types';
import { expectNarrationAudio, isSegmentAudio, pasteText, play } from './helpers';

function signal() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test('partial upload and failed deletion play the error cue without a success or trash cue', async ({
  page,
  request,
}) => {
  const title = `Interface sound deletion refusal ${Date.now()}`;
  const source = await request.post('/api/documents/text', {
    headers: { 'X-LTTS-Client': 'e2e' },
    data: { title, text: 'A short document that must remain in the library.' },
  });
  expect(source.status()).toBe(201);
  const { id } = (await source.json()) as { id: string };
  await page.route(`**/api/documents/${id}*`, (route) =>
    route.request().method() === 'DELETE'
      ? route.fulfill({ status: 409, json: { code: 'busy', message: 'The local file is busy.' } })
      : route.continue(),
  );

  await watchCues(page);
  await page.goto('/settings#playback');
  const success = await previewCue(page, 'Success');
  const failure = await previewCue(page, 'Error');
  const trash = await previewCue(page, 'Delete');
  const mode = interfaceSoundMode(page);
  await mode.selectOption('minimal');
  await expect(mode).toHaveValue('minimal');
  await page
    .getByRole('navigation', { name: 'Main', exact: true })
    .getByRole('link', { name: 'Library', exact: true })
    .click();

  const beforeUpload = (await playedCues(page)).length;
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Upload documents', exact: true }).first().click();
  await (
    await choosing
  ).setFiles([
    {
      name: 'interface-accepted.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('A real import.'),
    },
    {
      name: 'interface-unsupported.xyz',
      mimeType: 'text/plain',
      buffer: Buffer.from('Refused.'),
    },
  ]);
  await expect(page.getByText('Added 1 of 2 documents', { exact: true })).toBeVisible();
  const outcomesAfter = async (index: number) =>
    (await playedCues(page))
      .slice(index)
      .map(({ fingerprint }) => fingerprint)
      .filter((fingerprint) => [success, failure, trash].includes(fingerprint));
  await expect.poll(() => outcomesAfter(beforeUpload)).toEqual([failure]);
  expect(
    (await playedCues(page)).slice(beforeUpload).map(({ fingerprint }) => fingerprint),
  ).toEqual([failure]);

  const beforeDelete = (await playedCues(page)).length;
  const options = page.getByRole('button', { name: `Options for ${title}`, exact: true });
  await options.click();
  await page.getByRole('button', { name: 'Delete…', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Delete this document?' });
  await confirmation.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(confirmation.getByRole('alert')).toBeVisible();
  await expect.poll(() => outcomesAfter(beforeDelete)).toEqual([failure]);
  expect(
    (await playedCues(page)).slice(beforeDelete).map(({ fingerprint }) => fingerprint),
  ).toEqual([failure]);
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(options).toBeVisible();
});

test('export result cues follow a watched run and do not replay when reopening it', async ({
  page,
}) => {
  const jobs = new Map<string, JobOut>();
  let newest = '';
  let clock = Date.UTC(2026, 0, 1);
  const nextTime = () => new Date(++clock).toISOString();
  await page.route('**/api/exports', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    newest = String(jobs.size + 1).padStart(32, '0');
    const now = nextTime();
    const job: JobOut = {
      id: newest,
      kind: 'export',
      payload: {},
      errorCode: null,
      result: null,
      createdAt: now,
      updatedAt: now,
      message: 'Exporting synthetic narration.',
      progress: 0.1,
      status: 'running',
    };
    jobs.set(newest, job);
    await route.fulfill({ status: 202, json: job });
  });
  await page.route('**/api/jobs/*', (route) => {
    const job = jobs.get(new URL(route.request().url()).pathname.split('/').at(-1) ?? '');
    return job ? route.fulfill({ json: job }) : route.continue();
  });
  await page.route('**/api/exports/*/cancel', (route) =>
    route.fulfill({ status: 202, json: jobs.get(newest) }),
  );

  const finish = (status: 'succeeded' | 'failed' | 'canceled') => {
    const job = jobs.get(newest)!;
    jobs.set(newest, {
      ...job,
      status,
      updatedAt: nextTime(),
      result:
        status === 'succeeded'
          ? { filename: 'synthetic.wav', durationS: 1, sizeBytes: 32000 }
          : null,
    });
  };

  await watchCues(page);
  await page.goto('/settings#playback');
  const start = await previewCue(page, 'Play');
  const cancel = await previewCue(page, 'Pause');
  const success = await previewCue(page, 'Success');
  const failure = await previewCue(page, 'Error');
  await interfaceSoundMode(page).selectOption('full');
  await page
    .getByRole('navigation', { name: 'Main', exact: true })
    .getByRole('link', { name: 'Library', exact: true })
    .click();
  await page.getByRole('button', { name: 'Paste text', exact: true }).first().click();
  const paste = page.getByRole('dialog', { name: 'Paste text' });
  await paste
    .getByRole('textbox', { name: 'Text', exact: true })
    .fill('An export feedback fixture.');
  await paste.getByRole('button', { name: 'Add to library' }).click();
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/u);
  const open = page
    .getByRole('button', { name: 'Export audio', exact: true })
    .filter({ visible: true });
  const dialog = page.getByRole('dialog', { name: 'Export audio' });
  await open.click();

  const outcomesAfter = async (index: number) =>
    (await playedCues(page))
      .slice(index)
      .map(({ fingerprint }) => fingerprint)
      .filter((fingerprint) => [start, cancel, success, failure].includes(fingerprint));
  const begin = async () => {
    const before = (await playedCues(page)).length;
    await dialog.getByRole('button', { name: 'Start export' }).click();
    await expect(dialog.getByRole('progressbar', { name: 'Export progress' })).toBeVisible();
    await expect.poll(() => outcomesAfter(before)).toEqual([start]);
    return before;
  };

  const foreground = await begin();
  finish('failed');
  await expect(dialog.getByText('Export failed', { exact: true })).toBeVisible();
  await expect.poll(() => outcomesAfter(foreground)).toEqual([start, failure]);

  await expect.poll(async () => (await playedCues(page)).at(-1)?.ended).toBe(true);
  const background = await begin();
  await dialog.getByRole('button', { name: 'Keep running in background' }).click();
  const backgroundPoll = page.waitForResponse((response) =>
    response.url().endsWith(`/api/jobs/${newest}`),
  );
  finish('succeeded');
  expect((await backgroundPoll).ok()).toBe(true);
  await open.click();
  await expect(dialog.getByText('Your audio is ready', { exact: true })).toBeVisible();
  expect(await outcomesAfter(background)).toEqual([start]);

  const canceled = await begin();
  await dialog.getByRole('button', { name: 'Cancel export' }).click();
  const confirmation = page.getByRole('dialog', { name: 'Cancel this export?' });
  await confirmation.getByRole('button', { name: 'Cancel export' }).click();
  await expect(confirmation).toBeHidden();
  expect(await outcomesAfter(canceled)).toEqual([start]);
  finish('canceled');
  await expect(dialog.getByText('Export canceled', { exact: true })).toBeVisible();
  await expect.poll(() => outcomesAfter(canceled)).toEqual([start, cancel]);
});

test('interface cues leave real Kokoro buffering and paused states untouched', async ({
  page,
  request,
}) => {
  const voices = await request.get('/api/voices', { headers: { 'X-LTTS-Client': 'e2e' } });
  expect(voices.ok()).toBe(true);
  const catalog = (await voices.json()) as { id: string; available: boolean }[];
  test.skip(
    !catalog.some(({ id, available }) => id === 'kokoro:af_heart' && available),
    'Kokoro is not installed in this test runtime.',
  );

  interface NarrationProbe {
    playCalls: number;
    pauseCalls: number;
    audio?: HTMLMediaElement;
  }
  const KEY = 'ttsTestNarrationState';
  await page.addInitScript((key) => {
    const probe: NarrationProbe = { playCalls: 0, pauseCalls: 0 };
    Reflect.set(window, key, probe);
    const nativePlay = HTMLMediaElement.prototype.play;
    const nativePause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      probe.playCalls += 1;
      probe.audio = this;
      return nativePlay.call(this);
    };
    HTMLMediaElement.prototype.pause = function (this: HTMLMediaElement) {
      probe.pauseCalls += 1;
      return nativePause.call(this);
    };
  }, KEY);
  const narration = () =>
    page.evaluate((key) => {
      const { audio, playCalls, pauseCalls } = Reflect.get(window, key) as NarrationProbe;
      return { playCalls, pauseCalls, paused: audio?.paused, time: audio?.currentTime };
    }, KEY);

  await watchCues(page);
  await page.goto('/settings#playback');
  const menuCue = await previewCue(page, 'Menu');
  const pauseCue = await previewCue(page, 'Pause');
  await interfaceSoundMode(page).selectOption('full');
  const sentence =
    'The old ferry crossed the gray water while Mara watched the lighthouse from the upper deck, waiting for the bell that announced the end of the journey.';
  await pasteText(page, sentence, 'Buffered interface cue fixture');

  const intercepted = signal();
  const release = signal();
  await page.route('**/segments/0/audio?*', async (route) => {
    intercepted.resolve();
    await release.promise;
    await route.continue();
  });
  const player = page.getByRole('region', { name: 'Audio player' });
  const mixer = player.getByRole('button', { name: /^Audio mixer/ }).filter({ visible: true });
  const soundDuringMixer = async () => {
    const before = (await playedCues(page)).length;
    await mixer.click();
    await expect(page.getByRole('dialog', { name: 'Audio mixer' })).toBeVisible();
    await expect
      .poll(async () =>
        (await playedCues(page)).slice(before).some(({ fingerprint }) => fingerprint === menuCue),
      )
      .toBe(true);
    await page.keyboard.press('Escape');
  };

  const firstAudio = page.waitForResponse((response) => isSegmentAudio(response, 0));
  try {
    await play(page);
    await intercepted.promise;
    const buffering = await narration();
    // The Play cue can coalesce an ordinary mixer click, even while the narration request is held.
    await expect.poll(async () => (await playedCues(page)).every(({ ended }) => ended)).toBe(true);
    await soundDuringMixer();
    expect((await narration()).playCalls).toBe(buffering.playCalls);
    expect((await narration()).pauseCalls).toBe(buffering.pauseCalls);
  } finally {
    release.resolve();
  }
  expectNarrationAudio(await firstAudio);
  await expect.poll(async () => (await narration()).time).toBeGreaterThan(0);
  const beforePause = (await playedCues(page)).length;
  await player.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(async () => (await narration()).paused).toBe(true);
  // The Pause cue starts in a later task. Earlier cues can all be finished before it even starts.
  // Opening the mixer during Pause intentionally coalesces the click.
  await expect
    .poll(async () => {
      const cues = await playedCues(page);
      return (
        cues.slice(beforePause).some(({ fingerprint }) => fingerprint === pauseCue) &&
        cues.every(({ ended }) => ended)
      );
    })
    .toBe(true);
  const paused = await narration();
  await soundDuringMixer();
  expect(await narration()).toEqual(paused);
});
