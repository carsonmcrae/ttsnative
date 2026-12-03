// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify application themes across the shell and during active read-along.
 * Scope: Theme selection, persistence, contrast, responsive settings and optional visual evidence.
 * Does NOT belong: Model inference or native Windows accessibility tooling.
 */
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { pasteText, play, seriousViolations, waitForActiveSegment } from './helpers';

const desktop = { width: 1440, height: 960 };
const themes = [
  ['Neutral Light', 'light'],
  ['Neutral Dark', 'dark'],
  ['Paper', 'paper'],
  ['Sepia', 'sepia'],
  ['Night', 'night'],
  ['High Contrast Light', 'contrast-light'],
  ['High Contrast Dark', 'contrast-dark'],
  ['Custom', 'custom'],
] as const;
const showcase = themes.filter(([, id]) => ['light', 'paper', 'sepia', 'night'].includes(id));
const harbor =
  'The tide was turning. A narrow path wound down the hill, past the orchard and through a low stone gate. ' +
  'At the end of it, an old ferry waited in the pale morning light.\n\n' +
  'Mara stopped to listen. The wind moved through the grass, then fell quiet. Somewhere beyond the headland, a bell sounded twice.';

const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main', exact: true });
const player = (page: Page) => page.getByRole('region', { name: 'Audio player' });
const themeGroup = (page: Page) => page.getByRole('radiogroup', { name: 'Theme', exact: true });

async function chooseTheme(page: Page, [name, id]: (typeof themes)[number]): Promise<void> {
  const choice = themeGroup(page).getByRole('radio', { name, exact: true });
  await choice.click();
  await expect(choice).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', id);
  // The root attribute can update before inherited text has repainted in WebKit.
  await expect
    .poll(() =>
      page
        .locator('#appearance-title')
        .evaluate(
          (heading) => getComputedStyle(heading).color === getComputedStyle(document.body).color,
        ),
    )
    .toBe(true);
}

async function shellColors(page: Page) {
  return page.evaluate(() => {
    const nodes = [
      document.body,
      document.querySelector('#desktop-sidebar-nav')?.closest('aside'),
      document.querySelector('.player-dock'),
    ];
    return nodes.map((node) => (node ? getComputedStyle(node).backgroundColor : undefined));
  });
}

function silentWav(seconds: number): Buffer {
  const samples = seconds * 8000;
  // 8-bit unsigned PCM at 8000 Hz. Padding the samples with 128 produces silence.
  const header = Buffer.from(
    '524946460000000057415645666d74201000000001000100401f0000401f0000010008006461746100000000',
    'hex',
  );
  header.writeUInt32LE(samples + 36, 4);
  header.writeUInt32LE(samples, 40);
  return Buffer.concat([header, Buffer.alloc(samples, 128)]);
}

async function mockNarration(page: Page) {
  const seconds = 60;
  const wav = silentWav(seconds);
  await page.route('**/segments/*/audio?*', (route) =>
    route.fulfill({
      contentType: 'audio/wav',
      headers: {
        'X-Audio-Duration': String(seconds),
        'X-Word-Timings': '[[0,15000],[15000,30000],[30000,45000],[45000,60000]]',
      },
      body: wav,
    }),
  );
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      Object.assign(window, { appearancePlayback: this });
      return play.call(this);
    };
  });
}

const playbackTime = (page: Page) =>
  page.evaluate(
    () =>
      (window as Window & { appearancePlayback?: HTMLAudioElement }).appearancePlayback
        ?.currentTime ?? 0,
  );

test('switches the shell while narration keeps its sentence and media clock', async ({ page }) => {
  await page.setViewportSize(desktop);
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await mockNarration(page);
  const title = 'The Last Ferry';
  await pasteText(page, harbor, title);
  await play(page);
  await waitForActiveSegment(page, 0);
  await expect(page.locator('[data-active-word="true"]')).toBeVisible();
  const position = player(page).getByRole('slider', { name: 'Position in document' });
  const initialPosition = await position.getAttribute('aria-valuetext');
  const neutral = await shellColors(page);
  await mainNav(page).getByRole('link', { name: 'Settings' }).click();
  await expect.poll(() => playbackTime(page)).toBeGreaterThan(0.5);
  const before = await playbackTime(page);
  await chooseTheme(page, themes[2]);
  const paper = await shellColors(page);
  for (const [index, color] of paper.entries()) {
    expect(color).toBeTruthy();
    expect(color).not.toBe(neutral[index]);
  }
  expect(new Set(paper).size).toBe(paper.length);
  await expect(player(page).getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(position).toHaveAttribute('aria-valuetext', initialPosition!);
  await expect.poll(() => playbackTime(page)).toBeGreaterThan(before);
  await player(page)
    .getByRole('link', { name: `Open ${title}` })
    .click();
  await waitForActiveSegment(page, 0);
  await expect(page.locator('[data-active-word="true"]')).toBeVisible();
  await expect(page.locator('.reader-text')).toContainText('The tide was turning.');
  await page.getByRole('button', { name: 'Immersive reading mode', exact: true }).click();
  await page.getByRole('button', { name: 'Reading preferences', exact: true }).click();
  const reading = page.getByRole('dialog', { name: 'Reading preferences' });
  const immersiveBefore = await playbackTime(page);
  await reading.getByLabel('App theme').selectOption('night');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await page.keyboard.press('Escape');
  await waitForActiveSegment(page, 0);
  await expect(page.locator('[data-active-word="true"]')).toBeVisible();
  await expect.poll(() => playbackTime(page)).toBeGreaterThan(immersiveBefore);
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
});

test('keeps the presets accessible across contrast choices and a narrow screen @cross-browser', async ({
  browserName,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/settings#appearance');
  await expect(themeGroup(page).getByRole('radio', { name: 'System', exact: true })).toBeChecked();
  for (const theme of themes) {
    await chooseTheme(page, theme);
    if (browserName === 'chromium' || (browserName === 'webkit' && theme[1] === 'paper')) {
      await expect.poll(() => seriousViolations(page), { message: theme[0] }).toEqual([]);
    }
  }
  await page.getByLabel('Base palette').selectOption('night');
  await page.getByLabel('Accent color').selectOption('berry');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme-base', 'night');
  await expect(page.locator('html')).toHaveAttribute('data-theme-accent', 'berry');
  if (browserName === 'chromium') {
    await expect
      .poll(() => seriousViolations(page), { message: 'Custom Night with Berry' })
      .toEqual([]);
  }
  const horizontalOverflow = await themeGroup(page).evaluate(
    (group) => group.scrollWidth > group.clientWidth,
  );
  expect(horizontalOverflow).toBe(false);
  const restore = page.getByRole('button', { name: 'Restore appearance defaults' });
  await restore.press('Enter');
  await page.getByRole('button', { name: 'Restore appearance', exact: true }).click();
  await expect(restore).toBeFocused();
  await expect(themeGroup(page).getByRole('radio', { name: 'System', exact: true })).toBeChecked();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

async function capture(page: Page, info: TestInfo, theme: string, screen: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await page.screenshot({ path: info.outputPath(theme, screen + '.png'), animations: 'disabled' });
}

async function captureImmersiveReader(page: Page, info: TestInfo, theme: string, screen: string) {
  const immersive = page.getByRole('button', { name: 'Immersive reading mode', exact: true });
  await immersive.click();
  const reader = page.locator('[data-immersive-reader]');
  await expect(reader).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await capture(page, info, theme, screen);
  await page.keyboard.press('Escape');
  await expect(reader).toBeHidden();
}

async function seedWritingDesk(page: Page) {
  await page.goto('/write');
  await page.getByRole('button', { name: 'New manuscript' }).click();
  const dialog = page.getByRole('dialog', { name: 'New manuscript' });
  const title = 'Notes from the Headland';
  await dialog.getByLabel('Title').fill(title);
  await dialog.getByRole('button', { name: 'Create manuscript' }).click();
  await page.getByRole('button', { name: 'Markdown source', exact: true }).click();
  await page.getByRole('textbox', { name: 'Chapter text' }).fill(harbor);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  return title;
}

async function prepareShowcase(page: Page) {
  // Keep the shared install prompt from hiding the book and Library cards in the screenshots.
  await page.route('**/api/engines', async (route) => {
    const response = await route.fetch();
    const engines = (await response.json()) as { id: string; status: string }[];
    await route.fulfill({
      response,
      json: engines.map((engine) =>
        engine.id === 'kokoro' ? { ...engine, status: 'ready' } : engine,
      ),
    });
  });
  for (const [title, text] of [
    ['The Tidal Atlas', 'At low tide the reefs appeared as dark lines in the shallows.'],
    ['Through the Orchard', 'She took the old stone path home between the pear trees.'],
  ]) {
    const created = await page.request.post('/api/documents/text', {
      headers: { 'X-LTTS-Client': 'web' },
      data: { title, text },
    });
    expect(created.ok()).toBe(true);
  }
}

/** Run with LTTS_CAPTURE_APPEARANCE=1 to collect full app views in Playwright's output directory. */
test('captures the app across the showcase themes', async ({ page }, info) => {
  test.skip(process.env.LTTS_CAPTURE_APPEARANCE !== '1', 'Optional screenshot collection');
  await page.setViewportSize(desktop);
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await prepareShowcase(page);
  const draft = await seedWritingDesk(page);
  const title = 'The Last Ferry at Low Tide';
  await pasteText(page, harbor, title);
  await expect(page.locator('.reader-text')).toBeVisible();
  for (const theme of showcase) {
    const [, id] = theme;
    await mainNav(page).getByRole('link', { name: 'Settings' }).click();
    await chooseTheme(page, theme);
    await capture(page, info, id, 'desktop-settings');
    await mainNav(page).getByRole('link', { name: 'Library' }).click();
    await expect(
      page.getByRole('main').getByRole('link', { name: title, exact: true }),
    ).toBeVisible();
    await expect(player(page)).toBeVisible();
    await capture(page, info, id, 'desktop-library');
    await page.getByRole('button', { name: 'Search TTSNative' }).click();
    await expect(page.getByRole('dialog', { name: 'Search TTSNative' })).toBeVisible();
    await capture(page, info, id, 'desktop-global-search');
    await page.keyboard.press('Escape');
    await player(page)
      .getByRole('link', { name: `Open ${title}` })
      .click();
    await expect(page.locator('.reader-text')).toBeVisible();
    await capture(page, info, id, 'desktop-reader');
    await captureImmersiveReader(page, info, id, 'desktop-immersive-reader');
    await mainNav(page).getByRole('link', { name: 'Writing desk' }).click();
    await page.getByRole('link', { name: new RegExp(draft) }).click();
    const chapter = page.getByRole('textbox', { name: 'Chapter text' });
    await expect(chapter).toBeVisible();
    await capture(page, info, id, 'desktop-writing-desk');
    await chapter.evaluate((editor) => editor.scrollIntoView({ block: 'center' }));
    await capture(page, info, id, 'desktop-writing-canvas');
    await mainNav(page).getByRole('link', { name: 'Voice Studio' }).click();
    const createVoice = page.getByRole('button', { name: 'Create voice' }).first();
    await expect(createVoice).toBeVisible();
    await capture(page, info, id, 'desktop-voice-studio');
    await createVoice.click();
    await expect(page.getByRole('dialog', { name: 'Create a voice' })).toBeVisible();
    await capture(page, info, id, 'desktop-voice-dialog');
    await page.keyboard.press('Escape');
  }
  await mainNav(page).getByRole('link', { name: 'Settings' }).click();
  await chooseTheme(page, themes[2]);
  for (const [name, viewport] of [
    ['tablet-portrait', { width: 820, height: 1180 }],
    ['tablet-landscape', { width: 1180, height: 820 }],
    ['phone', { width: 390, height: 844 }],
  ] as const) {
    await page.setViewportSize(viewport);
    await mainNav(page).getByRole('link', { name: 'Settings' }).click();
    await expect(themeGroup(page)).toBeVisible();
    await capture(page, info, 'paper', name + '-settings');
    await player(page)
      .getByRole('link', { name: `Open ${title}` })
      .click();
    await expect(page.locator('.reader-text')).toBeVisible();
    await capture(page, info, 'paper', name + '-reader');
    await captureImmersiveReader(page, info, 'paper', name + '-immersive-reader');
  }
});
