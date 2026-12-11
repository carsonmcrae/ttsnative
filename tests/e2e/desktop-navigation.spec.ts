// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the installed app's navigation layout in the Chromium engine.
 * Scope: Page history, nested Settings location, sidebar collapse, and the project website link.
 * Does NOT belong: Windows pointer drag, resizing, or native window commands (desktop tests).
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

function historyButtons(page: Page) {
  const navigation = page.getByRole('navigation', { name: 'Page history' });
  return {
    back: navigation.getByRole('button', { name: 'Go back' }),
    forward: navigation.getByRole('button', { name: 'Go forward' }),
  };
}

test('desktop history revisits exact routes and the collapsed sidebar stays navigable', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, '__TTSNATIVE_DESKTOP__', { value: true }),
  );
  await page.goto('/library?source=history');
  const { back, forward } = historyButtons(page);
  await expect(back).toBeDisabled();
  await expect(forward).toBeDisabled();

  const sidebar = page.getByRole('navigation', { name: 'Main' }).first();
  const website = page
    .getByRole('complementary')
    .getByRole('link', { name: 'Open TTSNative website' });
  await expect(website).toBeVisible();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(website).toBeVisible();
  await expect(website).toHaveAttribute('href', 'https://ttsnative.com/');
  await sidebar.getByRole('link', { name: 'Settings' }).click();
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByText('Playback', { exact: true })
    .click();
  await expect(page).toHaveURL(/\/settings#playback$/);
  await back.click();
  await expect(page).toHaveURL(/\/settings$/);
  await back.click();
  await expect(page).toHaveURL(/\/library\?source=history$/);
  await forward.click();
  await forward.click();
  await expect(page).toHaveURL(/\/settings#playback$/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await expect(sidebar.getByRole('link', { name: 'Settings' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('local browser history keeps the exact page and the Library heading fits a narrow window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/library?view=recent');
  const title = page.getByRole('heading', { level: 1, name: 'Library' });
  const description = page.locator('main header').filter({ has: title }).getByRole('paragraph');
  await expect(description).toBeVisible();
  expect((await description.boundingBox())?.height).toBeLessThan(75);

  const sidebar = page.getByRole('navigation', { name: 'Main' }).first();
  const { back, forward } = historyButtons(page);
  await expect(back).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Close window' })).toHaveCount(0);
  await sidebar.getByRole('link', { name: 'Settings' }).click();
  await expect(back).toBeEnabled();
  await back.click();
  await expect(page).toHaveURL(/\/library\?view=recent$/);
  await forward.click();
  await expect(page).toHaveURL(/\/settings$/);

  await page.setViewportSize({ width: 360, height: 768 });
  const website = page.getByRole('link', { name: 'Open TTSNative website' });
  await expect(website).toBeVisible();
  await page
    .context()
    .route('https://ttsnative.com/', (route) => route.fulfill({ body: 'Test website' }));
  const popup = page.waitForEvent('popup');
  await website.click();
  const outside = await popup;
  await expect(outside).toHaveURL('https://ttsnative.com/');
  await expect(page).toHaveURL(/\/settings$/);
  await outside.close();
});

async function expectInside(content: Locator, container: Locator) {
  await expect(content).toBeVisible();
  const child = await content.boundingBox();
  const parent = await container.boundingBox();
  if (!child || !parent) throw new Error('Cannot measure the Library layout');
  expect(child.x).toBeGreaterThanOrEqual(parent.x - 1);
  expect(child.x + child.width).toBeLessThanOrEqual(parent.x + parent.width + 1);
  expect(
    await content.evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBeLessThanOrEqual(1);
}

async function expectTopAligned(left: Locator, right: Locator) {
  await expect(left).toBeVisible();
  const leftBox = await left.boundingBox();
  const rightBox = await right.boundingBox();
  if (!leftBox || !rightBox) throw new Error('Cannot measure the Library layout');
  expect(Math.abs(leftBox.y - rightBox.y)).toBeLessThanOrEqual(1);
  expect(leftBox.x + leftBox.width).toBeLessThan(rightBox.x);
}

test('the populated Library keeps actions and long text inside its available width', async ({
  page,
  request,
}, testInfo) => {
  const headers = { 'X-LTTS-Client': 'web' };
  for (const index of [1, 2]) {
    const document = await request.post('/api/documents/text', {
      headers,
      data: {
        title: `Library layout ${testInfo.project.name} ${index}`,
        text: 'A document in the populated Library.',
      },
    });
    expect(document.status()).toBe(201);
  }
  const folderName = `${'Reference'.repeat(7)}-${testInfo.project.name.slice(0, 10)}-${testInfo.retry}`;
  const created = await request.post('/api/library/folders', {
    headers,
    data: { name: folderName },
  });
  expect(created.status()).toBe(201);
  const folder: { id: string } = await created.json();
  const query = 'UnmatchedText'.repeat(13);

  for (const width of [320, 512, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/library');
    const main = page.getByRole('main');
    const title = page.getByRole('heading', { name: 'Library', level: 1, exact: true });
    const header = main.locator('header').filter({ has: title });
    const search = main.getByRole('searchbox', { name: 'Search your library' });
    await expect(search).toBeVisible();
    const views = main.getByRole('navigation', { name: 'Library views' });
    if (width === 1440) await expectTopAligned(views, search);
    for (const action of ['More import options', 'Paste text', 'Upload documents']) {
      const button = header.getByRole('button', { name: action, exact: true });
      await expectInside(button, header);
      await button.click({ trial: true });
    }
    const imports = header.getByRole('button', { name: 'More import options' });
    await imports.click();
    const menu = page.getByRole('dialog', { name: 'More import options' });
    await expect(menu.getByRole('button', { name: 'Import a web page' })).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Review a scanned PDF' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(imports).toBeFocused();

    if (width === 320) {
      await expect(views).toBeHidden();
      const openOrganizer = main.getByRole('button', { name: 'Organize library' });
      await openOrganizer.click();
      const organize = page.getByRole('dialog', { name: 'Organize library' });
      await expect(organize.getByRole('button', { name: 'New collection' })).toBeVisible();
      await expect(organize.getByRole('button', { name: 'New folder' })).toBeVisible();
      await expect(
        organize.getByRole('button', { name: `Options for ${folderName}` }),
      ).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(openOrganizer).toBeFocused();
    }

    await search.fill(query);
    const noMatches = main.getByText(`No documents match “${query}”.`, { exact: true });
    await expectInside(noMatches, noMatches.locator('..'));

    await page.goto(`/library?folder=${folder.id}`);
    const heading = main.getByRole('heading', { name: folderName, level: 2, exact: true });
    await expectInside(heading, heading.locator('..'));
    if (width === 1440) await expectTopAligned(views, search);
  }
});
