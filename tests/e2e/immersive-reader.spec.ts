// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify Immersive Reading Mode in the real browser and record its presentation.
 * Scope: Keyboard, touch, preferences, chapter navigation, text selection and Kokoro narration.
 * Does NOT belong: Physical devices or judging audio quality.
 */
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import {
  expectNarrationAudio,
  isSegmentAudio,
  pasteText,
  play,
  seriousViolations,
} from './helpers';

test.use({ colorScheme: 'light', reducedMotion: 'reduce', video: 'on' });

const title = 'The Lantern at Greywater';
const firstChapter = 'Chapter One: The Ferry';
const secondChapter = 'Chapter Two: The Far Shore';
const passage = 'The water was as still as the glass in the lantern.';
const denseParagraph = Array.from(
  { length: 48 },
  (_, index) => `At marker ${index + 1} the ferryman lowered his oar and listened.`,
).join(' ');
const book = [
  firstChapter,
  '\u2003The ferryman kept a lantern on the old landing. Each evening he set it out before the last boat, while the stones were still warm from the sun.',
  `Mist was beginning to gather under the far bank. ${passage} From the village road he heard a gate close, and then the hills were quiet.`,
  '“It will hold,” said Mara, testing the rope with her heel. She could make out the top of the mill and the oak that leaned above the ferry path.',
  'On the landing, the lamplighter had left a bundle of letters beneath a flat stone. The topmost envelope was marked with a name the ferryman had never heard.',
  'He turned the bundle over, looking for a return address. When he found none, he put the letters into the little drawer where he kept a spare wick and the ferry bell.',
  denseParagraph,
  secondChapter,
  'By morning the road on the far shore was covered in yellow leaves. Mara walked along it until she could see the old landing again across the water.',
].join('\n\n');

const enterButton = (page: Page) =>
  page.getByRole('button', { name: 'Immersive reading mode', exact: true });
const controlsButton = (page: Page) =>
  page.getByRole('button', { name: 'Reading controls', exact: true });
const actions = (page: Page) => page.getByRole('group', { name: 'Reader actions' });
const exitButton = (page: Page) =>
  actions(page).getByRole('button', { name: 'Exit immersive reading mode', exact: true });
const progress = (page: Page) => page.getByLabel('Listening progress');
const reader = (page: Page) => page.locator('[data-immersive-reader]');
const home = (page: Page) => reader(page).getByRole('link', { name: 'TTSNative Home' });
const column = (page: Page) =>
  page.locator('.reader-text').filter({ has: page.locator('.reader-seg') });

async function openBook(page: Page) {
  await page.goto('/library');
  await page
    .getByTestId('file-input')
    .first()
    .setInputFiles({
      name: title + '.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(book),
    });
  await expect(enterButton(page)).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: firstChapter })).toBeVisible();
}

async function screenshot(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(name + '.png');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path, animations: 'disabled' });
  await testInfo.attach(name, { path, contentType: 'image/png' });
}

async function openActions(page: Page) {
  const toggle = controlsButton(page);
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  return actions(page);
}

async function zoomLimit(page: Page, direction: 'in' | 'out') {
  const zoom = (await openActions(page)).getByRole('group', { name: 'Reading zoom' });
  const step = zoom.getByRole('button', { name: 'Zoom ' + direction });
  for (let move = 0; move < 8 && (await step.isEnabled()); move++) await step.click();
  await expect(step).toBeDisabled();
  const reset = zoom.getByRole('button', { name: 'Reset reading zoom' });
  await expect(reset).toHaveText(direction === 'in' ? '200%' : '80%');
  return reset;
}

async function enterFullscreen(page: Page) {
  await (await openActions(page)).getByRole('button', { name: 'Enter fullscreen' }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
}

async function checkFullscreen(
  page: Page,
  testInfo: TestInfo,
  checkPlayback?: (fullscreen: boolean) => Promise<void>,
) {
  if (!(await page.evaluate(() => document.fullscreenEnabled))) {
    testInfo.annotations.push({ type: 'fullscreen', description: 'Fullscreen API unavailable' });
    return;
  }
  const isFullscreen = () => page.evaluate(() => document.fullscreenElement !== null);
  await enterFullscreen(page);
  await checkPlayback?.(true);
  await (await openActions(page)).getByRole('button', { name: 'Exit fullscreen' }).click();
  await expect.poll(isFullscreen).toBe(false);
  await checkPlayback?.(false);
  await expect(reader(page)).toBeVisible();
  if ((await controlsButton(page).getAttribute('aria-expanded')) === 'true')
    await controlsButton(page).press('Escape');
}

async function openPreferences(page: Page) {
  await page.getByRole('button', { name: 'Reading preferences', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Reading preferences' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function expectNoHorizontalOverflow(page: Page) {
  await expect
    .poll(() =>
      page.getByRole('main').evaluate((main) => Math.max(0, main.scrollWidth - main.clientWidth)),
    )
    .toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
}

test('supports a keyboard-accessible toolbar, Zen, fullscreen and device preferences', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openBook(page);
  await expect(enterButton(page)).toHaveText('');
  const indent = page.locator('.reader-text p').first();
  const originalIndent = await indent.evaluate(
    (paragraph) => getComputedStyle(paragraph).textIndent,
  );
  expect(Number.parseFloat(originalIndent)).toBeGreaterThan(0);

  await enterButton(page).press('Enter');
  await expect(controlsButton(page)).toBeFocused();
  await expect(controlsButton(page)).toHaveCSS('border-top-width', '0px');
  await expect(controlsButton(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(exitButton(page)).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Main', exact: true })).toBeHidden();
  await expect(page.getByRole('region', { name: 'Audio player' })).toBeHidden();
  await expect(progress(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(home(page)).toHaveAttribute('href', '/library');

  await openActions(page);
  await reader(page).getByRole('heading', { level: 1, name: title, exact: true }).click();
  await expect(actions(page)).toBeHidden();
  await expect(controlsButton(page)).toHaveAttribute('aria-expanded', 'false');
  expect(
    Number.parseFloat(await indent.evaluate((paragraph) => getComputedStyle(paragraph).textIndent)),
  ).toBeGreaterThan(0);
  await expect(page.locator('.reader-text p').filter({ hasText: denseParagraph })).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  expect(await seriousViolations(page)).toEqual([]);
  await screenshot(page, testInfo, 'immersive-desktop-light');

  await controlsButton(page).press('Enter');
  await expect(actions(page)).toBeVisible();
  await actions(page).getByRole('button', { name: 'Hide reading toolbar' }).press('Enter');
  await expect(controlsButton(page)).toBeFocused();
  await expect(progress(page)).toBeHidden();
  await expect(exitButton(page)).toBeHidden();
  await page.keyboard.press('Tab');
  await expect(page.locator('.reader-seg[tabindex="0"]')).toBeFocused();
  await controlsButton(page).focus();
  await screenshot(page, testInfo, 'immersive-desktop-zen');

  await controlsButton(page).press('Enter');
  await expect(actions(page).getByRole('link', { name: 'TTSNative Home' })).toBeVisible();
  await actions(page).getByRole('button', { name: 'Show reading toolbar' }).press('Enter');
  await expect(progress(page)).toBeVisible();
  await expect(actions(page)).toBeHidden();
  const preferences = await openPreferences(page);
  await preferences.getByRole('switch', { name: 'Customize appearance for this book' }).click();
  const fontSize = () =>
    column(page).evaluate((text) => Number.parseFloat(getComputedStyle(text).fontSize));
  const initialSize = await fontSize();
  const initialWidth = (await column(page).boundingBox())!.width;
  await preferences.getByLabel('App theme').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await preferences.getByText('Page and chapter layout', { exact: true }).click();
  await preferences.getByLabel('Reading width').selectOption('narrow');
  await expect
    .poll(async () => (await column(page).boundingBox())!.width)
    .toBeLessThan(initialWidth);
  const sizes = preferences.getByRole('group', { name: 'Text size', exact: true });
  await sizes.getByText('Large', { exact: true }).click();
  await expect(sizes.getByRole('radio', { name: 'Large', exact: true })).toBeChecked();
  await expect.poll(fontSize).toBeGreaterThan(initialSize);
  const previousSize = await fontSize();
  const largest = sizes.getByRole('radio', { name: 'Extra large', exact: true });
  await largest.press('Space');
  await expect(largest).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(preferences).toBeHidden();
  await expect(reader(page)).toBeVisible();
  await expect.poll(fontSize).toBeGreaterThan(previousSize);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expectNoHorizontalOverflow(page);
  expect(await seriousViolations(page)).toEqual([]);
  await screenshot(page, testInfo, 'immersive-tablet-landscape-dark');
  await checkFullscreen(page, testInfo, async (fullscreen) => {
    if (!fullscreen) return;
    await zoomLimit(page, 'in');
    await screenshot(page, testInfo, 'immersive-fullscreen-200');
    await zoomLimit(page, 'out');
  });
  await controlsButton(page).press('Enter');
  await expect(actions(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(controlsButton(page)).toBeFocused();
  await expect(exitButton(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(enterButton(page)).toBeFocused();
  await expect(reader(page)).toHaveCount(0);
  await expect.poll(fontSize).toBeGreaterThan(previousSize);

  await enterButton(page).click();
  const resetZoom = await zoomLimit(page, 'out');
  await page.reload();
  await expect(reader(page)).toBeVisible();
  await expect(controlsButton(page)).toHaveAttribute('aria-expanded', 'false');
  await openActions(page);
  await expect(resetZoom).toHaveText('80%');
  await resetZoom.click();
  await expect(resetZoom).toHaveText('100%');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 768, height: 1024 });
  const saved = await openPreferences(page);
  await expect(
    saved.getByRole('switch', { name: 'Customize appearance for this book' }),
  ).toBeChecked();
  await expect(
    saved
      .getByRole('group', { name: 'Text size', exact: true })
      .getByRole('radio', { name: 'Extra large', exact: true }),
  ).toBeChecked();
  await saved.getByText('Page and chapter layout', { exact: true }).click();
  await expect(saved.getByLabel('Reading width')).toHaveValue('narrow');
  await expect(saved.getByLabel('App theme')).toHaveValue('dark');
  await saved.getByLabel('App theme').selectOption('sepia');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');
  await saved.getByRole('button', { name: 'Close', exact: true }).click();
  await expectNoHorizontalOverflow(page);
  await screenshot(page, testInfo, 'immersive-tablet-portrait-sepia');
  const text = page.getByRole('button', { name: passage, exact: true });
  const position = () => text.evaluate((node) => node.closest('p')!.getBoundingClientRect().top);
  await text.evaluate((node) => {
    const main = node.closest('main')!;
    main.scrollTop +=
      node.closest('p')!.getBoundingClientRect().top - main.getBoundingClientRect().top - 64;
  });
  const beforeZoom = await position();
  const halfLine = await text.evaluate((node) => parseFloat(getComputedStyle(node).lineHeight) / 2);
  await selectPassage(text);
  await (await openActions(page)).getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => Math.abs((await position()) - beforeZoom)).toBeLessThan(halfLine);
  await expect(text).toBeInViewport();
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe(passage);
  await exitButton(page).click();
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe(passage);
  await expect(page.getByRole('group', { name: 'Text selection tools' })).toBeVisible();
  await enterButton(page).click();
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe(passage);
  await page.evaluate(() => document.getSelection()?.removeAllRanges());

  if (await page.evaluate(() => document.fullscreenEnabled)) await enterFullscreen(page);
  await home(page).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(
    page.getByRole('main').getByRole('heading', { name: 'Library', exact: true }),
  ).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
});

async function selectPassage(sentence: Locator) {
  await sentence.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
}

test('fits a short phone and keeps touch controls, chapters and selection usable @mobile', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBook(page);
  await enterButton(page).tap();
  await expect(controlsButton(page)).toBeInViewport();
  await expect(controlsButton(page)).toHaveAttribute('aria-expanded', 'false');
  const { width, height } = (await controlsButton(page).boundingBox())!;
  expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  await expect(home(page)).toBeInViewport();
  await controlsButton(page).tap();
  await expect(actions(page)).toBeVisible();
  // Tap the page gutter, where there is no sentence playback action.
  await page.getByRole('main').tap({ position: { x: 4, y: 110 } });
  await expect(actions(page)).toBeHidden();
  await expect(controlsButton(page)).toHaveAttribute('aria-expanded', 'false');
  await expectNoHorizontalOverflow(page);
  await screenshot(page, testInfo, 'immersive-phone-light');
  await page.setViewportSize({ width: 320, height: 520 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '125%';
  });
  await zoomLimit(page, 'in');
  await controlsButton(page).tap();
  await expect(progress(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous section', exact: true })).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  expect(await seriousViolations(page)).toEqual([]);
  await screenshot(page, testInfo, 'immersive-phone-short-controls-200');
  await page.getByRole('button', { name: 'Next section', exact: true }).tap();
  await expect(page.getByRole('heading', { level: 2, name: secondChapter })).toBeInViewport();
  await page.getByRole('button', { name: 'Contents', exact: true }).tap();
  const contents = page.getByRole('dialog', { name: 'Contents' });
  await contents.getByRole('button', { name: new RegExp(firstChapter) }).tap();
  await expect(contents).toBeHidden();
  await expect(page.getByRole('heading', { level: 2, name: firstChapter })).toBeInViewport();

  const text = page.getByRole('button', { name: passage, exact: true });
  await text.scrollIntoViewIfNeeded();
  await selectPassage(text);
  const tools = page.getByRole('group', { name: 'Text selection tools' });
  await expect(tools).toBeInViewport();
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe(passage);
  await tools.getByRole('button', { name: 'Voice & effect', exact: true }).tap();
  await expect(page.getByRole('dialog', { name: 'Voice and effect' })).toBeVisible();
});

async function increaseFullscreenReadingZoom(page: Page) {
  const measurements = () =>
    reader(page).evaluate((book) => {
      const glyphHeight = (element: Element) => {
        const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()!;
        const range = document.createRange();
        range.setStart(text, 0);
        range.setEnd(text, 1);
        return range.getBoundingClientRect().height;
      };

      return {
        sentence: glyphHeight(book.querySelector('.reader-seg')!),
        title: glyphHeight(book.querySelector('h1')!),
        width: book.querySelector('.reader-text')!.getBoundingClientRect().width,
      };
    });
  const zoom = (await openActions(page)).getByRole('group', { name: 'Reading zoom' });
  const reset = zoom.getByRole('button', { name: 'Reset reading zoom' });
  const before = await measurements();
  const toolbarHeight = (await controlsButton(page).boundingBox())!.height;
  await expect(reset).toHaveText('100%');
  await zoom.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await measurements()).sentence).toBeGreaterThan(before.sentence);
  const after = await measurements();
  const scale = Number.parseInt(await reset.innerText(), 10) / 100;
  expect(scale).toBeGreaterThan(1);
  expect(after.title).toBeGreaterThan(before.title);
  expect(after.width / before.width).toBeCloseTo(scale, 1);
  expect((await controlsButton(page).boundingBox())!.height).toBe(toolbarHeight);
}

type MediaProbe = { audio?: HTMLMediaElement; playCount: number; pauseCount: number };
type MediaWindow = typeof globalThis & { narrationProbe: MediaProbe };

async function watchNarration(page: Page) {
  await page.addInitScript(() => {
    const probe: MediaProbe = { playCount: 0, pauseCount: 0 };
    (globalThis as MediaWindow).narrationProbe = probe;
    const playMedia = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      probe.audio = this;
      probe.playCount++;
      return playMedia.call(this);
    };
    const pauseMedia = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause = function (this: HTMLMediaElement) {
      if (probe.audio === this && !this.paused) probe.pauseCount++;
      return pauseMedia.call(this);
    };
  });
  return () =>
    page.evaluate(() => {
      const { audio, playCount, pauseCount } = (globalThis as MediaWindow).narrationProbe;
      return {
        src: audio?.currentSrc,
        time: audio?.currentTime ?? 0,
        paused: audio?.paused ?? true,
        playCount,
        pauseCount,
      };
    });
}

test.describe('narration demonstration', () => {
  test('keeps genuine Kokoro audio and live highlighting across reading and fullscreen switches', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1200, height: 780 });
    const media = await watchNarration(page);
    await pasteText(
      page,
      [
        'When the first light came across the water the ferryman went down to the landing and watched the tide turn slowly beneath the old stones while a long line of swallows passed over the silent mill and disappeared into the fields beyond the village.',
        'His daughter met him on the path with the key to the boathouse and they talked for a little while about the work they would begin when the morning mist returned to the headland.',
        ...Array.from({ length: 30 }, (_, i) => `Mara put chart ${i + 1} in the cabin window.`),
      ].join('\n\n'),
      'A Morning at Greywater',
    );
    const first = page.locator('.reader-seg[data-index="0"]');
    await expect(first).toBeVisible();
    const original = await first.elementHandle();
    const audioResponse = page.waitForResponse((response) => isSegmentAudio(response, 0));
    await play(page);
    expectNarrationAudio(await audioResponse);
    await expect.poll(async () => (await media()).time).toBeGreaterThan(0.3);
    const before = await media();

    await enterButton(page).click();
    await expect(first).toHaveAttribute('data-active', 'true');
    await expect(first.locator('[data-active-word]')).toBeVisible();
    await expect.poll(async () => (await media()).time).toBeGreaterThan(before.time);
    const during = await media();
    const uninterrupted = {
      src: before.src,
      playCount: before.playCount,
      pauseCount: before.pauseCount,
      paused: false,
    };
    expect(during).toMatchObject(uninterrupted);
    await screenshot(page, testInfo, 'immersive-narration-active');

    const fullscreenPositions: number[] = [];
    let previousTime = during.time;
    await checkFullscreen(page, testInfo, async (fullscreen) => {
      if (fullscreen) await increaseFullscreenReadingZoom(page);
      await expect.poll(async () => (await media()).time).toBeGreaterThan(previousTime);
      const current = await media();
      expect(current).toMatchObject(uninterrupted);
      await expect(first.locator('[data-active-word]')).toBeVisible();
      fullscreenPositions.push(current.time);
      previousTime = current.time;
    });
    await page.keyboard.press('Escape');
    await expect(enterButton(page)).toBeFocused();
    await expect.poll(async () => (await media()).time).toBeGreaterThan(previousTime);
    const after = await media();
    expect(after).toMatchObject(uninterrupted);
    expect(await first.evaluate((element, previous) => element === previous, original)).toBe(true);

    await enterButton(page).click();
    await expect(reader(page)).toHaveCSS('--immersive-zoom', '1.1');
    await page.getByRole('main').evaluate((main) => {
      main.scrollTop = main.scrollHeight;
    });
    const second = page.locator('.reader-seg[data-index="1"]');
    await expect(second).not.toBeInViewport();
    await expect(second).toHaveAttribute('data-active', 'true', { timeout: 60_000 });
    await expect(second).toBeInViewport();
    await expect
      .poll(async () => {
        const current = await media();
        return current.src !== before.src && !current.paused && current.time > 0.25;
      })
      .toBe(true);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect.poll(async () => (await media()).paused).toBe(true);
    const paused = await media();
    await page.getByRole('button', { name: /^(Play|Resume)$/ }).click();
    await expect.poll(async () => (await media()).time).toBeGreaterThan(paused.time);

    await (await openActions(page)).getByRole('button', { name: 'Show audio player' }).click();
    const player = page.getByRole('region', { name: 'Audio player' });
    await expect(player.getByRole('slider', { name: 'Position in document' })).toBeVisible();
    await expect(player.getByRole('button', { name: /Voice:/ })).toBeVisible();
    await (await openActions(page)).getByRole('button', { name: 'Hide audio player' }).click();
    await expect(player).toBeHidden();
    await testInfo.attach('media positions through mode switches', {
      body: JSON.stringify({ before, during, fullscreenPositions, after }, null, 2),
      contentType: 'application/json',
    });
  });
});
