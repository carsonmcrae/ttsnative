// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the default assistant can operate TTSNative without any inference runtime.
 * Scope: Chat entry, a real no-model API action, authorization and the resulting Writing Desk route.
 * Does NOT belong: Mocking local model calls or installing a runtime.
 */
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

test('offers two separate optional writing runtimes and returns to app commands', async ({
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
  await chat.getByRole('button', { name: 'Use a local AI model' }).click();
  await expect(chat.getByRole('button', { name: 'Ollama', exact: true })).toBeVisible();
  await chat.getByRole('button', { name: 'llama.cpp', exact: true }).click();
  await expect.poll(() => chosen).toContain('llama-cpp');
  await expect(chat.getByText(/llama\.cpp (runtime|is running in local-only mode)/i)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('optional-runtime-picker.png') });
  await chat.getByRole('button', { name: 'Back to app commands' }).click();
  await expect(chat.getByLabel('Ask the assistant')).toBeVisible();
  expect(downloads).toEqual([]);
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
