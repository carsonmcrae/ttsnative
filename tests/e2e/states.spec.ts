// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Empty, missing-model, accessibility and mobile checks in real browsers.
 * Scope: First-run library state; a server with no models shows install guidance and a clear player
 *   error instead of failing silently; axe finds no serious/critical violations on the main screens;
 *   phone layouts have no horizontal overflow, usable touch targets and working uploads/playback.
 * Does NOT belong: The core reading journey (reader.spec.ts).
 */
import { expect, test } from '@playwright/test';
import { pasteText, play, seriousViolations, uploadFixture } from './helpers';

test('missing voice model shows install guidance and an actionable player error @cross-browser', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('The E2E app URL is required.');
  const withoutModels = new URL('/library', baseURL);
  withoutModels.port = String(Number(withoutModels.port) - 1);
  await page.goto(withoutModels.href);
  await expect(page.getByText('Install the voice model to start listening')).toBeVisible();
  await expect(page.getByRole('button', { name: /Install Kokoro/ }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Paste text' }).first().click();
  await page.getByRole('dialog').getByLabel('Text').fill('No model is installed yet.');
  await page.getByRole('dialog').getByRole('button', { name: 'Add to library' }).click();
  await play(page);
  const player = page.getByRole('region', { name: 'Audio player' });
  await expect(player.getByRole('alert')).toContainText("isn't installed");
  await expect(player.getByRole('link', { name: 'Open Settings' })).toBeVisible();
});

test('main screens have no serious accessibility violations', async ({ page }) => {
  await pasteText(page, 'Accessibility check. Second sentence.', 'A11y');
  for (const path of [
    '/library',
    new URL(page.url()).pathname,
    '/voices',
    '/studio',
    '/settings',
  ]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect((await seriousViolations(page)).map((v) => `${path}: ${v}`)).toEqual([]);
  }
});

test('settings category links preserve URL history and focus', async ({ page }) => {
  await page.goto('/settings#privacy');
  const sections = page.getByRole('navigation', { name: 'Settings sections' });
  await expect(sections.getByRole('heading', { name: 'Connections', level: 2 })).toBeVisible();
  const system = sections.getByRole('list', { name: 'System' });
  await expect(system.getByRole('link', { name: 'Privacy' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('group', { name: 'Privacy settings' })).toBeFocused();
  await system.getByRole('link', { name: 'About' }).press('Enter');
  await expect(page).toHaveURL(/#about$/);
  await expect(page.getByRole('group', { name: 'About settings' })).toBeFocused();
  await expect(page.getByRole('region', { name: 'Privacy' })).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole('region', { name: 'Privacy' })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('region', { name: 'About & diagnostics' })).toBeVisible();
  expect(
    await page.evaluate(() => ({
      window: document.documentElement.scrollTop,
      overflow: document.documentElement.scrollHeight - window.innerHeight,
    })),
  ).toEqual({ window: 0, overflow: 0 });
});

test('settings has a category chooser on phones @mobile', async ({ page }) => {
  await page.goto('/settings#playback');
  const picker = page.getByRole('combobox', { name: 'Settings section', exact: true });
  await expect(picker).toHaveValue('playback');
  await expect(picker.locator('optgroup')).toHaveCount(4);
  await expect(picker.locator('optgroup[label="Connections"] option[value="lan"]')).toHaveText(
    'Phones & tablets',
  );
  await expect(page.getByRole('navigation', { name: 'Settings sections' })).toBeHidden();
  await expect(page.getByRole('region', { name: 'Playback' })).toBeVisible();
  await picker.selectOption('appearance');
  await expect(page).toHaveURL(/#appearance$/);
  await expect(page.getByRole('region', { name: 'Appearance' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Playback' })).toHaveCount(0);
});

test('the Settings category chooser keeps keyboard focus in a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto('/settings#appearance');
  await expect(page.getByRole('group', { name: 'Appearance settings' })).toBeFocused();
  const picker = page.getByRole('combobox', { name: 'Settings section', exact: true });
  await picker.focus();
  await page.keyboard.press('ArrowDown');
  await expect(picker).toHaveValue('playback');
  await expect(picker).toBeFocused();
  await expect(picker).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('ArrowDown');
  await expect(page).toHaveURL(/#pronunciation$/);
  await expect(picker).toBeFocused();
});

test('Library counts align with labels and controls across views and nested folders', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 760 });
  await pasteText(page, 'A sample document to organize.', 'Library alignment sample');
  await page.goto('/library');
  const rail = page.getByRole('navigation', { name: 'Library views' });
  await rail.getByRole('button', { name: 'New collection' }).click();
  const collection = page.getByRole('dialog', { name: 'New collection' });
  await collection.getByLabel('Name').fill('Alignment collection');
  await collection.getByRole('button', { name: 'Create collection' }).click();
  await rail.getByRole('button', { name: 'New folder' }).click();
  const folder = page.getByRole('dialog', { name: 'New folder' });
  await folder.getByLabel('Name').fill('Alignment folder');
  await folder.getByRole('button', { name: 'Create folder' }).click();
  for (const [parent, name] of [
    ['Alignment folder', 'Alignment subfolder'],
    ['Alignment subfolder', 'Alignment grandchild'],
  ] as const) {
    await rail.getByRole('button', { name: `Options for ${parent}` }).press('Enter');
    await page.getByRole('button', { name: 'New subfolder…' }).click();
    await folder.getByLabel('Name').fill(name);
    await folder.getByRole('button', { name: 'Create folder' }).click();
  }

  const rows = rail.getByRole('link', {
    name: /^(All documents|Continue reading|Favorites|Recently added|Alignment)/,
  });
  const spread = (positions: number[]) => Math.max(...positions) - Math.min(...positions);
  const counts = rows.locator('.tabular-nums');
  await expect(counts).toHaveCount(8);
  const ends = await counts.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().right),
  );
  expect(spread(ends)).toBeLessThan(1);

  const topLevel = rail.getByRole('link', {
    name: /^(All documents|Continue reading|Favorites|Recently added|Alignment collection|Alignment folder) /,
  });
  await expect(topLevel).toHaveCount(6);
  for (const selector of ['svg', 'span[title]']) {
    const left = await topLevel
      .locator(selector)
      .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().left));
    expect(spread(left)).toBeLessThan(1);
    const nested = await rows
      .filter({ hasText: 'Alignment grandchild' })
      .locator(selector)
      .boundingBox();
    expect(nested?.x).toBeGreaterThan(Math.max(...left));
  }

  const menuColumn = rail.getByRole('button', {
    name: /^(New collection|New folder|Options for Alignment)/,
  });
  await expect(menuColumn).toHaveCount(6);
  expect(
    spread(
      await menuColumn.evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().left),
      ),
    ),
  ).toBeLessThan(1);
  const disclosure = rail.getByRole('button', { name: /^Collapse Alignment/ });
  await expect(disclosure).toHaveCount(2);
  expect(
    spread(
      await disclosure.evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().left),
      ),
    ),
  ).toBeLessThan(1);

  const subfolder = rail.getByRole('link', { name: /^Alignment subfolder/ });
  await subfolder.click();
  await expect(subfolder).toHaveAttribute('aria-current', 'page');
  expect(
    await subfolder.evaluate((element) =>
      Math.abs(
        element.getBoundingClientRect().width -
          element.parentElement!.getBoundingClientRect().width,
      ),
    ),
  ).toBeLessThan(1);
  await rail.getByRole('button', { name: 'Collapse Alignment subfolder' }).click();
  await expect(rail.getByRole('link', { name: /^Alignment grandchild/ })).toHaveCount(0);
});

for (const mode of ['narrow window', 'phone @mobile']) {
  test(`voice catalog filters fit at 320 CSS pixels on a ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/voices');
    const grade = page.getByLabel('Upstream grade');
    const filters = page.getByRole('button', { name: /^Filters & sort/ });
    await expect(filters).toHaveAttribute('aria-expanded', 'false');
    await expect(grade).toBeHidden();
    await filters.click();
    await expect(grade.locator('option[value="A"]')).toHaveCount(1);
    await page.getByLabel('Sort by').selectOption('grade');
    await grade.selectOption('A');
    await expect(page.getByRole('heading', { level: 3, name: /^Heart/ })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: /^Bella/ })).toHaveCount(0);
    await expect(page.getByLabel('Comparison passage')).toBeVisible();
    const maxRight = await page
      .getByRole('main')
      .locator('input, select, textarea')
      .evaluateAll((elements) =>
        Math.max(...elements.map((element) => element.getBoundingClientRect().right)),
      );
    expect(maxRight).toBeLessThanOrEqual(321);
    await filters.click();
    await expect(filters).toHaveAccessibleName('Filters & sort, 2 active');
    await expect(grade).toBeHidden();
    await expect(page.getByRole('heading', { level: 3, name: /^Heart/ })).toBeVisible();
    await filters.click();
    await expect(grade).toHaveValue('A');
  });
}

test('multiple files are added from the picker with individual results @mobile @cross-browser', async ({
  page,
}) => {
  await page.goto('/library');
  const input = page.getByTestId('file-input').first();
  await expect(input).toHaveAttribute('multiple', '');
  await input.setInputFiles([
    {
      name: 'first.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('The first document can be read.'),
    },
    {
      name: 'disguised.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('This file is really plain text.'),
    },
    {
      name: 'last.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('The last document can be read too.'),
    },
  ]);
  await expect(page.getByText('Added 2 of 3 documents')).toBeVisible();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByText(/disguised.pdf: .*extension/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'first.txt', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'last.txt', exact: true }).click();
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/);
  await expect(page.getByText('The last document can be read too.')).toBeVisible();
});

test.describe('phones @mobile', () => {
  test('layout fits the screen and controls are touch-sized', async ({ page }) => {
    await page.goto('/library');
    await expect(page.getByRole('navigation', { name: 'Main' }).last()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await pasteText(page, 'Mobile narration works. It plays on phones too.', 'Mobile');
    const playButton = page
      .getByRole('region', { name: 'Audio player' })
      .getByRole('button', { name: 'Play', exact: true });
    const box = await playButton.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    const audio = page.waitForResponse((r) => r.url().includes('/segments/0/audio'));
    await playButton.click();
    expect((await audio).status()).toBe(200);
    for (const path of ['/voices', '/studio', '/settings']) {
      await page.goto(path);
      const width = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(width, path).toBeLessThanOrEqual(1);
    }
  });

  test('every control on every page is at least 24 px square (WCAG 2.5.8)', async ({ page }) => {
    await pasteText(page, 'Touch targets matter. Every control should be easy to hit.', 'Touch');
    const reader = new URL(page.url()).pathname;
    for (const path of [
      '/library',
      '/explore',
      '/voices',
      '/studio',
      '/exports',
      '/settings',
      reader,
    ]) {
      await page.goto(path);
      // Measured once the page has drawn its controls, not while it is still loading.
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      const small = await page.evaluate(() =>
        [
          // Mirrors hidden from assistive technology (a checkbox's form input) aren't targets.
          ...document.querySelectorAll<HTMLElement>(
            ':is(button, [role="slider"], [role="switch"], select, input:not([type="hidden"])):not([aria-hidden="true"])',
          ),
        ]
          .map((element) => {
            // What a finger presses: a slider's whole track rather than the thumb the role sits
            // on, and a control's label too when pressing the label works it (a card-sized radio).
            const label =
              element instanceof HTMLInputElement || element instanceof HTMLButtonElement
                ? element.labels?.[0]
                : undefined;
            const target =
              element.getAttribute('role') === 'slider'
                ? (element.closest<HTMLElement>('[data-orientation]:not([role="slider"])') ??
                  element)
                : element;
            const own = target.getBoundingClientRect();
            const box = label
              ? (() => {
                  // Pressing either works, so the target is both together.
                  const other = label.getBoundingClientRect();
                  const visible = own.width > 1 && own.height > 1 ? own : other;
                  const left = Math.min(visible.left, other.left);
                  const top = Math.min(visible.top, other.top);
                  return {
                    width: Math.max(visible.right, other.right) - left,
                    height: Math.max(visible.bottom, other.bottom) - top,
                  };
                })()
              : own;
            const name = element.getAttribute('aria-label') ?? label?.textContent ?? '';
            return { box, name: name.trim().slice(0, 40), tag: element.tagName.toLowerCase() };
          })
          // Visually hidden controls without a label of their own are left out.
          .filter(({ box }) => box.width > 1 && box.height > 1)
          .filter(({ box }) => box.width < 24 || box.height < 24)
          .map(
            ({ box, name, tag }) =>
              `${tag} "${name}" ${Math.round(box.width)}×${Math.round(box.height)}`,
          ),
      );
      expect(small, path).toEqual([]);
    }
  });

  test('uploads work from a phone', async ({ page }) => {
    await uploadFixture(page, 'sample.pdf');
    await expect(page.getByText('Harbour Stories').first()).toBeVisible();
    await page.getByRole('button', { name: 'Contents' }).click();
    const contents = page.getByRole('dialog', { name: 'Contents' });
    await contents.getByText('The Storm').click();
    await expect(
      page.getByText('By midnight the wind had turned and the rain began.'),
    ).toBeVisible();
  });
});
