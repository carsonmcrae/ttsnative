// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that interface presets respect autoplay, user intent, and app visibility.
 * Scope: Minimal cold start, keyboard-only popovers, visibility cleanup, and existing preferences.
 * Does NOT belong: Hearing judgments or physical device mute and output transitions.
 */
import { expect, test, type Page } from '@playwright/test';
import { interfaceSoundMode, playedCues, previewCue, watchCues } from './interface-sound-probe';

test.use({ launchOptions: { args: ['--autoplay-policy=document-user-activation-required'] } });

const preferenceKey = 'ltts.interfaceSounds';
const audioProbe = 'ttsSoundPresetAudioContexts';
const coldAutoplay = 'ttsSoundPresetColdAutoplay';
const visibilityProbe = 'ttsSoundPresetHide';

function signal() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}

async function watchAudioContexts(page: Page, verifyColdAutoplay = false) {
  await page.addInitScript(
    ({ key, policyKey }) => {
      const contexts: AudioContext[] = [];
      const Native = globalThis.AudioContext;
      if (policyKey && location.pathname === '/library') {
        // Run before any page script; a test runner's later page.evaluate grants activation.
        const control = new Native();
        Reflect.set(window, policyKey, {
          inactive: !navigator.userActivation.hasBeenActive,
          state: control.state,
        });
        void control.close();
      }
      Reflect.set(window, key, contexts);
      globalThis.AudioContext = class extends Native {
        constructor(options?: AudioContextOptions) {
          super(options);
          contexts.push(this);
        }
      };
    },
    { key: audioProbe, policyKey: verifyColdAutoplay ? coldAutoplay : null },
  );
  return () =>
    page.evaluate(
      (key) => (Reflect.get(window, key) as AudioContext[]).map(({ state }) => state),
      audioProbe,
    );
}

const mainLink = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Main', exact: true })
    .getByRole('link', { name, exact: true });

async function openPlayback(page: Page) {
  await mainLink(page, 'Settings').click();
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('link', { name: 'Playback', exact: true })
    .click();
}

async function holdPaste(page: Page, title: string) {
  const entered = signal();
  const release = signal();
  await page.route('**/api/documents/text', async (route) => {
    entered.resolve();
    await release.promise;
    await route.continue();
  });
  await page.getByRole('button', { name: 'Paste text', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Paste text' });
  await dialog.getByLabel('Title (optional)').fill(title);
  await dialog
    .getByRole('textbox', { name: 'Text', exact: true })
    .fill('A short local acceptance document.');
  return { entered, release, submit: dialog.getByRole('button', { name: 'Add to library' }) };
}

test.describe('strict Chromium autoplay', () => {
  test('Minimal arms an actual operation and plays its asynchronous result only', async ({
    page,
  }) => {
    const audioStates = await watchAudioContexts(page, true);
    await watchCues(page);
    await page.addInitScript((key) => {
      if (localStorage.getItem(key) === null)
        localStorage.setItem(key, JSON.stringify({ mode: 'minimal', volume: 40 }));
    }, preferenceKey);
    await page.goto('/library');
    expect(await audioStates()).toEqual([]);
    const policy = await page.evaluate((key) => Reflect.get(window, key), coldAutoplay);
    expect(policy).toEqual({ inactive: true, state: 'suspended' });

    await page.getByRole('button', { name: 'More import options' }).press('Enter');
    await expect(page.getByRole('dialog', { name: 'More import options' })).toBeVisible();
    await page.keyboard.press('Escape');
    const { entered, release, submit } = await holdPaste(page, 'Minimal interface cue');
    expect(await audioStates()).toEqual([]);
    expect(await playedCues(page)).toEqual([]);
    try {
      await submit.press('Enter');
      await entered.promise;
      await expect.poll(audioStates).toEqual(['running']);
      await expect.poll(audioStates, { timeout: 6500 }).toEqual(['suspended']);
      expect(await playedCues(page)).toEqual([]);
    } finally {
      release.resolve();
    }
    await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/u);
    await expect
      .poll(async () => (await playedCues(page)).filter(({ ended }) => ended).length)
      .toBe(1);
    const first = (await playedCues(page))[0]!.fingerprint;
    await openPlayback(page);
    await expect(interfaceSoundMode(page)).toHaveValue('minimal');
    expect(await playedCues(page)).toHaveLength(1);
    expect(await previewCue(page, 'Success')).toBe(first);
  });
});

test('keyboard-only popover activations play once in Full while moving focus is quiet', async ({
  page,
  request,
}) => {
  const title = `Keyboard action cues ${Date.now()}`;
  const created = await request.post('/api/documents/text', {
    headers: { 'X-LTTS-Client': 'e2e' },
    data: { title, text: 'An editable document for keyboard testing.' },
  });
  expect(created.status()).toBe(201);
  await watchCues(page);
  await page.goto('/settings#playback');
  const menu = await previewCue(page, 'Menu');
  const action = await previewCue(page, 'Button click');
  await interfaceSoundMode(page).selectOption('full');
  await page.goto('/library');
  await page.getByRole('button', { name: `Options for ${title}` }).press('Enter');
  const options = page.getByRole('dialog', { name: `Options for ${title}` });
  const edit = options.getByRole('button', { name: 'Edit details…', exact: true });
  await expect(edit).toBeVisible();
  await expect.poll(async () => (await playedCues(page))[0]?.ended).toBe(true);
  expect((await playedCues(page)).map(({ fingerprint }) => fingerprint)).toEqual([menu]);
  await expect(options.getByRole('button', { name: 'Move to folder…' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(edit).toBeFocused();
  expect(await playedCues(page)).toHaveLength(1);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: `Details of “${title}”` })).toBeVisible();
  await expect.poll(async () => (await playedCues(page))[1]?.ended).toBe(true);
  expect((await playedCues(page)).map(({ fingerprint }) => fingerprint)).toEqual([menu, action]);
});

test('backgrounding drops an outstanding result and restoration waits for a new gesture', async ({
  page,
}) => {
  const audioStates = await watchAudioContexts(page);
  await watchCues(page);
  // Simulate the DOM visibility signal without pretending a headless tab changed physical focus.
  await page.addInitScript((key) => {
    let isHidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => isHidden });
    Reflect.set(window, key, (hidden: boolean) => {
      isHidden = hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
  }, visibilityProbe);
  const hide = (hidden: boolean) =>
    page.evaluate(
      ([key, value]) => {
        (Reflect.get(window, key) as (value: boolean) => void)(value);
      },
      [visibilityProbe, hidden] as const,
    );

  await page.goto('/settings#playback');
  await interfaceSoundMode(page).selectOption('full');
  await mainLink(page, 'Library').click();
  await expect(page).toHaveURL(/\/library$/u);
  const { entered, release, submit } = await holdPaste(page, 'Hidden outcome suppression');
  try {
    await submit.click();
    await entered.promise;
    await expect.poll(audioStates).toEqual(['running']);
    await hide(true);
    await expect.poll(audioStates).toEqual(['closed']);
  } finally {
    release.resolve();
  }
  await expect(page).toHaveURL(/\/read\/[0-9a-f]{32}$/u);
  const beforeRestore = (await playedCues(page)).length;
  await hide(false);
  await expect.poll(audioStates).toEqual(['closed']);
  expect(await playedCues(page)).toHaveLength(beforeRestore);
  await mainLink(page, 'Library').click();
  await expect(page).toHaveURL(/\/library$/u);
  await expect.poll(async () => (await playedCues(page)).length).toBeGreaterThan(beforeRestore);
});

test('legacy preferences preserve volume and migrate enabled and disabled modes', async ({
  page,
}) => {
  await page.goto('/settings#playback');
  for (const enabled of [true, false]) {
    await page.evaluate(
      ([key, on]) => {
        localStorage.setItem(key, JSON.stringify({ enabled: on, volume: 37 }));
      },
      [preferenceKey, enabled] as const,
    );
    await page.reload();
    await expect(interfaceSoundMode(page)).toHaveValue(enabled ? 'full' : 'off');
    await expect(page.getByRole('slider', { name: 'Interface sound volume' })).toHaveAttribute(
      'aria-valuenow',
      '37',
    );
  }
});
