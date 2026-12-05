// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify app commands and optional writing model setup through the browser.
 * Scope: Approved app actions, runtime choice, and a synthetic local Chat Completions endpoint.
 * Does NOT belong: Installing a runtime or testing the quality of a model's output.
 */
import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, type Page, test } from '@playwright/test';

async function openChat(page: Page) {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/library');
  await page.getByRole('button', { name: 'TTSNative Assistant', exact: true }).click();
  const chat = page.getByRole('dialog', { name: 'TTSNative Assistant' });
  await expect(chat.getByLabel('Ask the assistant')).toBeVisible();
  return chat;
}

test('creates and opens a manuscript through ordinary chat with inference disabled', async ({
  page,
  request,
}, testInfo) => {
  const headers = { 'X-LTTS-Client': 'web' };
  const list = async () => {
    const response = await request.get('/api/manuscripts', { headers });
    expect(response.ok()).toBeTruthy();
    return (await response.json()) as { id: string; title: string }[];
  };
  const startingIds = (await list()).map(({ id }) => id);
  const invokedModels: string[] = [];
  page.on('request', (sent) => {
    const path = new URL(sent.url()).pathname;
    if (
      path.startsWith('/api/local-assistant/setup') ||
      path === '/api/local-assistant/chat/stream'
    ) {
      invokedModels.push(path);
    }
  });

  const chat = await openChat(page);
  await page.screenshot({ path: testInfo.outputPath('command-chat-ready.png') });
  await chat.getByLabel('Ask the assistant').fill('Create a new book in the writing desk');
  await chat.getByRole('button', { name: 'Send', exact: true }).click();
  await chat.getByRole('button', { name: 'Review action' }).click();
  const confirmation = page.getByRole('dialog', { name: /Create/i });
  await expect(confirmation).toBeVisible();
  expect((await list()).map(({ id }) => id)).toEqual(startingIds);
  await confirmation.getByRole('button', { name: 'Approve action' }).click();
  await expect(page).toHaveURL(/\/write\/[0-9a-f]+$/);
  const created = (await list()).filter(({ id }) => !startingIds.includes(id));
  expect(created).toHaveLength(1);
  expect(page.url()).toContain(created[0]!.id);
  expect(invokedModels).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('command-created-manuscript.png') });
});

test('offers local runtimes and a custom writing endpoint, then returns to app commands', async ({
  page,
}, testInfo) => {
  const chosen: string[] = [];
  const downloads: string[] = [];
  page.on('request', (sent) => {
    const url = new URL(sent.url());
    if (url.pathname === '/api/local-assistant/setup') {
      chosen.push(url.searchParams.get('provider') ?? 'ollama');
    }
    if (url.pathname === '/api/local-assistant/setup/download') downloads.push(url.pathname);
  });
  const chat = await openChat(page);
  expect(chosen).toEqual([]);
  await chat.getByRole('button', { name: 'Use a writing model' }).click();
  await expect(chat.getByRole('button', { name: 'Ollama (recommended)' })).toBeVisible();
  await chat.getByRole('button', { name: 'llama.cpp', exact: true }).click();
  await expect.poll(() => chosen).toContain('llama-cpp');
  await expect(chat.getByText(/llama\.cpp (runtime|is running in local-only mode)/i)).toBeVisible();
  await chat.getByRole('button', { name: 'Custom endpoint' }).click();
  await expect(chat.getByLabel('API base URL')).toBeVisible();
  await expect(chat.getByLabel('Model ID')).toBeVisible();
  await expect(chat.getByRole('button', { name: 'Use model' })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('optional-runtime-picker.png') });
  await chat.getByRole('button', { name: 'Back to app commands' }).click();
  await expect(chat.getByLabel('Ask the assistant')).toBeVisible();
  expect(downloads).toEqual([]);
});

test('verifies a custom writing connection and streams its reply', async ({ page }) => {
  const key = 'E2E-KEY-SENTINEL';
  const localHistory = 'LOCAL-HISTORY-SENTINEL';
  const excerpt = 'EXCERPT-SENTINEL';
  const received: string[] = [];
  const modelServer = createServer((request, response) => {
    if (
      request.url !== '/v1/chat/completions' ||
      request.headers.authorization !== 'Bearer ' + key
    ) {
      response.writeHead(401).end();
      return;
    }
    request.setEncoding('utf8');
    let body = '';
    request.on('data', (chunk: string) => {
      body += chunk;
    });
    request.on('end', () => {
      received.push(body);
      if (received.length === 1) {
        response
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ choices: [{ message: { content: 'The lighthouse shines.' } }] }));
      } else {
        const event = { choices: [{ delta: { content: 'A line from the chosen endpoint.' } }] };
        response
          .writeHead(200, { 'Content-Type': 'text/event-stream' })
          .end(`data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`);
      }
    });
  });
  modelServer.listen(0, '127.0.0.1');
  await once(modelServer, 'listening');
  try {
    const address = modelServer.address();
    if (!address || typeof address === 'string') throw new Error('Missing local test model port.');
    const chat = await openChat(page);
    await chat.getByLabel('Ask the assistant').fill('Find books about ' + localHistory);
    await chat.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(chat.getByText('Find books about ' + localHistory)).toBeVisible();
    await chat.getByRole('button', { name: 'Use a writing model' }).click();
    await chat.getByRole('button', { name: 'Custom endpoint' }).click();
    const baseUrl = `http://127.0.0.1:${address.port}/v1`;
    await chat.getByLabel('API base URL').fill(baseUrl);
    await chat.getByLabel('Model ID').fill('test-writer');
    await chat.getByLabel('API key').fill(key);
    await chat.getByRole('button', { name: 'Test connection' }).click();
    await chat.getByRole('button', { name: 'Use model' }).click();
    await expect(chat.getByRole('combobox', { name: 'Writing model' })).toHaveValue('test-writer');
    await chat.getByLabel('Ask the assistant').fill('Write a line about autumn.');
    await expect(chat.getByText(baseUrl)).toBeVisible();
    await expect(chat.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
    await chat.getByRole('checkbox', { name: 'Send writing prompts to this endpoint' }).check();
    await chat.getByText('Add manuscript excerpt').click();
    await chat.getByLabel('Manuscript excerpt').fill(excerpt);
    await chat.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(chat.getByText('A line from the chosen endpoint.')).toBeVisible();
    expect(received).toHaveLength(2);
    expect(JSON.parse(received[0]!)).toMatchObject({ model: 'test-writer', stream: false });
    expect(JSON.parse(received[1]!)).toMatchObject({ model: 'test-writer', stream: true });
    expect(received[1]).toContain('Write a line about autumn.');
    expect(received[1]).toContain(excerpt);
    expect(received.join('')).not.toContain(localHistory);
    expect(received.join('')).not.toContain(key);
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
      key,
    );
    await chat.getByRole('button', { name: 'Manage models' }).click();
    await chat.getByRole('button', { name: 'Disconnect' }).click();
    await expect(chat.getByLabel('API base URL')).toHaveValue('');
  } finally {
    modelServer.close();
    modelServer.closeAllConnections();
  }
});

test('understands everyday writing, navigation, and partial book titles', async ({
  page,
  request,
}) => {
  const seeded = await request.post('/api/documents/text', {
    headers: { 'X-LTTS-Client': 'web' },
    data: {
      title: 'The Adventures of Sherlock Holmes',
      text: 'At dawn the detective walked down to the pier and read the letter.',
    },
  });
  expect(seeded.status()).toBe(201);
  const chat = await openChat(page);
  const ask = async (message: string) => {
    await chat.getByLabel('Ask the assistant').fill(message);
    await chat.getByRole('button', { name: 'Send', exact: true }).click();
    await chat.getByRole('button', { name: 'Review action' }).last().click();
  };

  await ask('Resume reading Sherlock holmes');
  const resume = page.getByRole('dialog', { name: 'Resume The Adventures of Sherlock Holmes' });
  await expect(resume).toBeVisible();
  await resume.getByRole('button', { name: 'Decline action' }).click();
  await ask('Open the writing desk');
  const writing = page.getByRole('dialog', { name: 'Open Writing Desk' });
  await expect(writing).toBeVisible();
  await writing.getByRole('button', { name: 'Decline action' }).click();
  await ask('Create a new manuscript about my life');
  const create = page.getByRole('dialog', { name: /^Create My Life$/i });
  await expect(create).toBeVisible();
  await create.getByRole('button', { name: 'Approve action' }).click();
  await expect(page).toHaveURL(/\/write\/[0-9a-f]+$/);
});

test('slash commands find actions and prefill a command for explicit submission', async ({
  page,
}, testInfo) => {
  const chat = await openChat(page);
  const input = chat.getByLabel('Ask the assistant');
  const menu = chat.getByRole('listbox', { name: 'Slash commands' });
  await input.fill('/');
  await expect(menu.getByRole('option').first()).toBeVisible();
  await input.fill('/create');
  await expect(menu.getByRole('option', { name: /create-manuscript/i })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('slash-command-menu.png') });
  await input.press('Enter');
  await expect(input).toHaveValue('/create-manuscript [title]');
  await expect(chat.getByRole('button', { name: 'Review action' })).toHaveCount(0);
  await input.fill('/create-manuscript A Tide Before Dawn');
  await chat.getByRole('button', { name: 'Send', exact: true }).click();
  await chat.getByRole('button', { name: 'Review action' }).click();
  const create = page.getByRole('dialog', { name: 'Create A Tide Before Dawn' });
  await expect(create).toBeVisible();
  await create.getByRole('button', { name: 'Approve action' }).click();
  await expect(page).toHaveURL(/\/write\/[0-9a-f]+$/);
});
