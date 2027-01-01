// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify poetry imports, real narration boundaries and non-destructive Markdown editing.
 * Scope: The same on-disk file through direct upload, Library review, and revised-copy workflows.
 * Does NOT belong: Mock parser or synthesis responses.
 */
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  expectNarrationAudio,
  isSegmentAudio,
  uploadFixture,
  waitForActiveSegment,
} from './helpers';

const fixture = 'tideglass-verse.md';
const heading = 'The Tideglass at Harbor Gate';
const verse = [
  { text: 'A bell rang.', boundary: 'sentence', pauseMs: 280 },
  { text: 'The gulls rose.', boundary: 'line', pauseMs: 420 },
  { text: 'Blue light crossed the water', boundary: 'line', pauseMs: 420 },
  { text: 'A lamplighter counted three', boundary: 'line', pauseMs: 420 },
  { text: 'The quiet carried it home.', boundary: 'paragraph', pauseMs: 620 },
] as const;
const headers = { 'X-LTTS-Client': 'web' };
const voice = 'kokoro:af_heart';

interface VerseSegment {
  index: number;
  text: string;
  paragraphIndex: number;
  boundary: string;
}

const fixtureBytes = () =>
  readFile(path.join(process.cwd(), 'tests', 'fixtures', 'documents', fixture));
const sentence = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function readJson<T>(pending: Promise<APIResponse>): Promise<T> {
  const response = await pending;
  await expect(response).toBeOK();
  return (await response.json()) as T;
}

async function uploadPoetry(page: Page) {
  await uploadFixture(page, fixture);
  const review = page.getByRole('dialog', { name: 'Review Markdown' });
  await expect(review.getByRole('region', { name: 'Reading preview' })).toBeVisible();
  return review;
}

async function documentId(page: Page) {
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/);
  return new URL(page.url()).pathname.split('/').at(-1)!;
}

function apiDocument(id: string) {
  return `/api/documents/${id}`;
}

async function firstSection(request: APIRequestContext, id: string) {
  return (
    await readJson<{ segments: VerseSegment[] }>(request.get(`${apiDocument(id)}/sections/0`))
  ).segments;
}

async function expectOriginalBytes(request: APIRequestContext, id: string, original: Buffer) {
  const response = await request.get(`${apiDocument(id)}/document-export?format=source`, {
    headers,
  });
  await expect(response).toBeOK();
  expect(response.headers()['content-disposition']).toBe('attachment; filename="original.md"');
  expect(await response.body()).toEqual(original);
}

async function pcmDurationMs(page: Page, response: APIResponse) {
  await expect(response).toBeOK();
  expect(response.headers()['content-type']).toBe('audio/wav');
  return page.evaluate(
    async (base64) => {
      const context = new OfflineAudioContext(1, 1, 24000);
      const wav = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const audio = await context.decodeAudioData(wav.buffer);
      const samples = audio.getChannelData(0);
      let soundEnd = samples.length;
      while (soundEnd > 0 && samples[soundEnd - 1] === 0) soundEnd--;
      return {
        trailingSilenceMs: ((samples.length - soundEnd) * 1000) / audio.sampleRate,
        voiced: samples.some((sample) => Math.abs(sample) > 0.01),
        quietTail: samples.slice(-240).every((sample) => Math.abs(sample) < 0.001),
      };
    },
    (await response.body()).toString('base64'),
  );
}

async function measurePauses(
  page: Page,
  request: APIRequestContext,
  id: string,
  segments: VerseSegment[],
) {
  const clips = segments.map(({ index }) => `${apiDocument(id)}/segments/${index}/audio`);
  const params = { voice, pace: 1 };
  const reference = [];
  for (const clip of clips)
    reference.push(await pcmDurationMs(page, await request.get(clip, { params })));
  const response = await request.put(`${apiDocument(id)}/styles`, {
    headers,
    data: { indexes: segments.map(({ index }) => index), pauseMs: 0 },
  });
  await expect(response).toBeOK();
  const measured = [];
  for (const [index, clip] of clips.entries()) {
    const baseline = await pcmDurationMs(page, await request.get(clip, { params }));
    const natural = reference[index]!;
    expect(natural.voiced && baseline.voiced).toBe(true);
    expect(natural.quietTail).toBe(true);
    // Kokoro can trim a different amount of speech on independent renders.
    // For this clean voice, measure the actual appended digital silence in each WAV.
    expect(baseline.trailingSilenceMs, verse[index]!.text).toBeLessThanOrEqual(5);
    const pauseMs = natural.trailingSilenceMs - baseline.trailingSilenceMs;
    expect(Math.abs(pauseMs - verse[index]!.pauseMs), verse[index]!.text).toBeLessThanOrEqual(5);
    measured.push({ ...verse[index], measuredMs: Math.round(pauseMs) });
  }
  return measured;
}

async function seedAnnotations(request: APIRequestContext, id: string, segment: VerseSegment) {
  const doc = apiDocument(id);
  const results = await Promise.all([
    request.post(`${doc}/bookmarks`, {
      headers,
      data: { segmentIndex: segment.index, note: 'Revisit this line.' },
    }),
    request.post(`${doc}/comments`, {
      headers,
      data: {
        sectionIndex: 0,
        paragraphIndex: segment.paragraphIndex,
        body: 'Check the rhythm here.',
      },
    }),
    request.put(`${doc}/cast`, {
      headers,
      data: { dialogueVoiceId: 'kokoro:bm_george', splitDialogue: false },
    }),
    request.put(`${doc}/characters`, {
      headers,
      data: { name: 'Mara', voiceId: 'kokoro:af_bella' },
    }),
  ]);
  for (const [index, response] of results.entries())
    expect(response.status()).toBe([201, 201, 200, 200][index]);
}

async function closeAtSentence(page: Page, index: number) {
  const player = page.getByRole('region', { name: 'Audio player' });
  const step = player.getByRole('button', { name: 'Next sentence', exact: true });
  for (let next = 0; next < index; next++) await step.click();
  await waitForActiveSegment(page, index);
  await player.getByRole('button', { name: 'Close reader' }).click();
  await page.getByRole('button', { name: 'Save and close' }).click();
  await expect(player).toHaveCount(0);
}

async function savedState(request: APIRequestContext, id: string) {
  const doc = apiDocument(id);
  const [detail, bookmarks, comments, cast, characters] = await Promise.all([
    readJson<{ progress: unknown }>(request.get(doc)),
    readJson(request.get(`${doc}/bookmarks`)),
    readJson(request.get(`${doc}/comments`)),
    readJson(request.get(`${doc}/styles`)),
    readJson(request.get(`${doc}/characters`)),
  ]);
  return { progress: detail.progress, bookmarks, comments, cast, characters };
}

test('indents hard returns but leaves wrapped prose flush @cross-browser', async ({
  page,
  request,
}) => {
  const prose =
    'The lamp shone across the water and the path beside the harbour '.repeat(3).trim() + '.';
  const { id } = await readJson<{ id: string }>(
    request.post('/api/documents/upload', {
      headers: { ...headers, 'Content-Type': 'text/markdown' },
      params: { filename: 'prose.md' },
      data: 'First line.\n' + prose + '  \nLast line.',
    }),
  );
  await page.goto('/read/' + id);
  await page.getByText('Reading settings', { exact: true }).click();
  const indent = page.getByRole('checkbox', { name: 'Indent paragraphs' });
  const first = sentence(page, 'First line.');
  const last = sentence(page, 'Last line.');
  await expect(last).toBeVisible();
  const left = () => first.evaluate((node) => node.getClientRects()[0]!.left);
  const margin = await left();
  await indent.check();
  const start = await left();
  expect(start).toBeGreaterThan(margin);
  const lines = await sentence(page, prose).evaluate((node) =>
    Array.from(node.getClientRects(), (rect) => rect.left),
  );
  expect(lines[0]).toBeCloseTo(start, 0);
  expect(lines[1]).toBeCloseTo(margin, 0);
  expect(await last.evaluate((node) => node.getClientRects()[0]!.left)).toBeCloseTo(start, 0);
  await indent.uncheck();
  expect(await last.evaluate((node) => node.getClientRects()[0]!.left)).toBeCloseTo(margin, 0);
});

test('keeps poetry line breaks in uploads and real narration without internet access', async ({
  page,
  context,
  request,
}, testInfo) => {
  await context.route(
    (url) => !['127.0.0.1', 'localhost'].includes(url.hostname),
    (route) => route.abort(),
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  const original = await fixtureBytes();
  const direct = await readJson<{ id: string }>(
    request.post('/api/documents/upload', {
      headers: { ...headers, 'Content-Type': 'text/markdown' },
      params: { filename: fixture },
      data: original,
    }),
  );
  const panel = await uploadPoetry(page);
  await panel.getByRole('button', { name: 'Add to library' }).click();
  const id = await documentId(page);
  const segments = await firstSection(request, id);
  expect(segments).toEqual(await firstSection(request, direct.id));
  const firstStanza = segments.slice(1, 1 + verse.length);
  expect(firstStanza.map(({ text, boundary }) => ({ text, boundary }))).toEqual(
    verse.map(({ text, boundary }) => ({ text, boundary })),
  );
  expect(new Set(firstStanza.map(({ paragraphIndex }) => paragraphIndex)).size).toBe(1);
  const next = segments[1 + verse.length]!;
  expect(next.paragraphIndex).not.toBe(firstStanza[0]!.paragraphIndex);
  await expect(
    page.getByRole('navigation', { name: 'Contents' }).getByText(heading, { exact: true }),
  ).toBeVisible();
  expect(segments[0]!.text).toBe(heading);

  const firstLine = sentence(page, verse[0].text);
  const paragraph = page.getByRole('paragraph').filter({ has: firstLine });
  await expect(paragraph.locator('br')).toHaveCount(3);
  for (const { text } of verse)
    await expect(paragraph.getByRole('button', { name: text, exact: true })).toBeVisible();
  await expect(paragraph).not.toContainText(next.text);
  await expect(sentence(page, next.text)).toBeVisible();
  const rows = await Promise.all(
    [...verse.map(({ text }) => text), next.text].map((text) =>
      sentence(page, text).evaluate((element) => element.getBoundingClientRect().top),
    ),
  );
  expect(rows[1]).toBe(rows[0]);
  for (let index = 2; index < rows.length; index++) {
    expect(rows[index]!).toBeGreaterThan(rows[index - 1]!);
  }
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await page.screenshot({ path: testInfo.outputPath('poetry-reader.png') });

  const wave = page.waitForResponse((response) => isSegmentAudio(response, firstStanza[0]!.index));
  await firstLine.click();
  expectNarrationAudio(await wave);
  for (const { index } of [...firstStanza.slice(1), next]) await waitForActiveSegment(page, index);
  await page
    .getByRole('region', { name: 'Audio player' })
    .getByRole('button', { name: 'Pause', exact: true })
    .click();
  const pauses = await measurePauses(page, request, id, firstStanza);
  const metricsPath = testInfo.outputPath('kokoro-pauses.json');
  await writeFile(metricsPath, JSON.stringify(pauses, null, 2));
  await testInfo.attach('kokoro-pauses', {
    path: metricsPath,
    contentType: 'application/json',
  });
});

test('reviews and revises a poetry file while preserving the original and prior reader state', async ({
  page,
  request,
}, testInfo) => {
  const original = await fixtureBytes();
  const source = original.toString('utf8').replaceAll('\r\n', '\n');
  const editedLine = 'Green light crossed the water';
  const editedSource = source.replace(verse[2].text, editedLine);
  const panel = await uploadPoetry(page);
  const editor = panel.getByRole('textbox', { name: 'Markdown source' });
  const preview = panel.getByRole('region', { name: 'Reading preview' });
  await expect(editor).toHaveValue(source);
  await expect(preview.getByRole('heading', { name: heading })).toHaveCount(1);
  await expect(preview).toContainText(verse[2].text);
  await editor.fill(editedSource);
  await expect(preview).toContainText(verse[2].text);
  await panel.getByRole('button', { name: 'Preview changes' }).click();
  await expect(preview).toContainText(editedLine);
  await page.screenshot({ path: testInfo.outputPath('poetry-review.png') });
  await panel.getByRole('button', { name: 'Add with edits' }).click();
  const previous = await documentId(page);
  await expect(sentence(page, editedLine)).toBeVisible();
  await expectOriginalBytes(request, previous, original);
  const segment = (await firstSection(request, previous)).find(({ text }) => text === editedLine)!;

  const library = page.getByRole('link', { name: 'Library', exact: true }).first();
  await closeAtSentence(page, segment.index);
  await seedAnnotations(request, previous, segment);
  const state = await savedState(request, previous);
  expect(state).toMatchObject({
    progress: { segmentIndex: segment.index, voiceId: voice },
    bookmarks: [{ note: 'Revisit this line.', text: editedLine }],
    comments: [{ body: 'Check the rhythm here.', paragraphIndex: segment.paragraphIndex }],
    cast: { dialogueVoiceId: 'kokoro:bm_george', splitDialogue: false },
    characters: expect.arrayContaining([
      expect.objectContaining({ name: 'Mara', voiceId: 'kokoro:af_bella' }),
    ]),
  });
  const previousLink = page
    .getByRole('link', { name: heading, exact: true })
    .and(page.locator(`a[href="/read/${previous}"]`));
  await page
    .getByRole('listitem')
    .filter({ has: previousLink })
    .getByRole('button', { name: `Options for ${heading}` })
    .click();
  await page.getByRole('button', { name: 'Edit Markdown source…' }).click();
  const revision = page.getByRole('dialog', { name: 'Edit Markdown source' });
  const revisionSource = revision.getByRole('textbox', { name: 'Markdown source' });
  await expect(revisionSource).toHaveValue(editedSource);
  const saveRevision = revision.getByRole('button', { name: 'Save revised copy' });
  await expect(saveRevision).toBeDisabled();
  const revisedTitle = 'Tideglass revised edition';
  const revisedLine = 'Silver light crossed the water';
  await revisionSource.fill(
    editedSource
      .replace('The Tideglass\nat Harbor Gate', revisedTitle)
      .replace(editedLine, revisedLine),
  );
  await saveRevision.click();
  const copy = await documentId(page);
  await expect(page.getByRole('heading', { level: 1, name: revisedTitle })).toBeVisible();
  await expect(sentence(page, revisedLine)).toBeVisible();
  expect(copy).not.toBe(previous);
  await expectOriginalBytes(request, copy, original);
  expect(await savedState(request, previous)).toEqual(state);
  await library.click();
  await expect(page.getByRole('link', { name: revisedTitle, exact: true })).toBeVisible();
  await previousLink.click();
  expect(await documentId(page)).toBe(previous);
  await waitForActiveSegment(page, segment.index);
  await expect(sentence(page, editedLine)).toBeVisible();
  await expect(sentence(page, revisedLine)).toHaveCount(0);
});
