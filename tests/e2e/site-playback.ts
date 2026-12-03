// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify handoff between the website reader and Kokoro recordings.
 * Scope: Real media controls and playback with deterministic browser speech callbacks.
 * Does NOT belong: The installed app playback engine or the static site server.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * A scripted SpeechSynthesis: one voice on the device, one online; records what it was asked and
 * queues utterances like a browser (window.finishUtterance() ends the one being spoken).
 */
export async function fakeSpeech(page: Page, hasDeviceVoice = true, extraVoices = 0) {
  const options = { includeDeviceVoice: hasDeviceVoice, extra: extraVoices };
  await page.addInitScript(({ includeDeviceVoice, extra }) => {
    const spoken: { text: string; rate: number; voice: string }[] = [];
    const onlineVoice = {
      name: 'Cloud Natural Voice',
      lang: 'en-US',
      localService: false,
      voiceURI: 'cloud',
      default: false,
    };
    const voices = [
      onlineVoice,
      {
        name: 'Device Voice',
        lang: 'en-US',
        localService: true,
        voiceURI: 'device',
        default: true,
      },
    ];
    for (let index = 0; index < extra; index++) {
      voices.push({
        ...onlineVoice,
        name: 'Online voice with a long descriptive name ' + index,
        voiceURI: 'extra-' + index,
      });
    }
    class Utterance {
      text: string;
      rate = 1;
      lang = '';
      voice: { name: string } | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    const queue: Utterance[] = [];
    const canceled: Utterance[] = [];
    let paused = false;
    // The real speechSynthesis is a read-only accessor, so it is redefined rather than assigned.
    Object.defineProperties(window, {
      SpeechSynthesisUtterance: { value: Utterance, configurable: true },
      spoken: { value: spoken },
      finishUtterance: {
        value: () => {
          if (paused) return;
          const finished = queue.shift();
          const queued = queue[0];
          finished?.onend?.();
          queued?.onstart?.();
        },
      },
      deliverCanceledSpeechEvents: {
        value: () => {
          for (const utterance of canceled.splice(0)) {
            utterance.onstart?.();
            utterance.onend?.();
            utterance.onerror?.({ error: 'interrupted' });
          }
        },
      },
      speechSynthesis: {
        configurable: true,
        value: {
          getVoices: () => (includeDeviceVoice ? voices : voices.slice(0, 1)),
          addEventListener: () => undefined,
          get speaking() {
            return queue.length > 0;
          },
          get paused() {
            return paused;
          },
          pause: () => {
            paused = true;
          },
          resume: () => {
            paused = false;
          },
          cancel: () => {
            spoken.push({ text: '(cancel)', rate: 0, voice: '' });
            for (const utterance of queue.splice(0)) {
              canceled.push(utterance);
              utterance.onerror?.({ error: 'interrupted' });
            }
          },
          speak: (u: Utterance) => {
            spoken.push({ text: u.text, rate: u.rate, voice: u.voice?.name ?? '' });
            queue.push(u);
            if (queue.length === 1) u.onstart?.();
          },
        },
      },
    });
  }, options);
}

export function playbackTests(siteUrl: () => string) {
  test('Kokoro samples and browser speech hand off cleanly @site', async ({ page }) => {
    await fakeSpeech(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(siteUrl() + '/');
    const heart = page.locator('audio[aria-label="Heart voice sample"]');
    const bella = page.locator('audio[aria-label="Bella voice sample"]');
    const speak = page.getByRole('button', { name: 'Speak', exact: true });
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    const status = page.locator('#speech-status');
    const play = (sample: Locator) => sample.evaluate((audio: HTMLAudioElement) => audio.play());
    const speaking = () => page.evaluate(() => window.speechSynthesis.speaking);
    const lateSpeechEvents = () =>
      page.evaluate(() => {
        (
          window as unknown as { deliverCanceledSpeechEvents(): void }
        ).deliverCanceledSpeechEvents();
      });

    // The first recording is reachable from the preceding link with Tab and starts with Space.
    await page.getByRole('link', { name: 'Hear Kokoro voices from the Windows app' }).focus();
    await page.keyboard.press('Tab');
    await expect(heart).toBeFocused();
    await page.keyboard.press('Space');
    await expect(heart).toHaveJSProperty('paused', false);

    await play(bella);
    await expect(bella).toHaveJSProperty('paused', false);
    await expect(heart).toHaveJSProperty('paused', true);

    await page.evaluate(async () => {
      const [first, second] = Array.from(
        document.querySelectorAll<HTMLAudioElement>('.home-voice-samples audio'),
      );
      if (!first || !second) throw new Error('The handoff fixture needs two recordings.');
      // Queue both play events in one turn, before either handler runs.
      second.pause();
      const superseded = first.play().catch((error: DOMException) => {
        if (error.name !== 'AbortError') throw error;
      });
      await Promise.all([superseded, second.play()]);
    });
    await expect(heart).toHaveJSProperty('paused', true);
    await expect(bella).toHaveJSProperty('paused', false);

    await page.getByLabel('Text to read').fill('A first sentence. A second sentence.');
    await speak.click();
    await expect(bella).toHaveJSProperty('paused', true);
    await expect(status).toHaveText('Speaking…');

    await play(heart);
    await expect(status).toHaveText('Stopped.');
    expect(await speaking()).toBe(false);
    await lateSpeechEvents();
    await expect(status).toHaveText('Stopped.');

    await speak.click();
    await expect(heart).toHaveJSProperty('paused', true);
    const beforeRestart = await page.locator('#speech-readalong span').first().elementHandle();
    await pause.click();
    await expect(status).toHaveText('Paused.');
    await play(bella);
    await expect(status).toHaveText('Stopped.');
    await expect(page.getByRole('button', { name: 'Resume', exact: true })).toHaveCount(0);
    await expect(pause).toBeDisabled();
    expect(await speaking()).toBe(false);

    await speak.click();
    expect(await beforeRestart?.evaluate((node) => node.isConnected)).toBe(true);
    await beforeRestart?.dispose();
    await lateSpeechEvents();
    await bella.dispatchEvent('play'); // A queued media event after the recording was paused.
    await expect(status).toHaveText('Speaking…');
    await expect(bella).toHaveJSProperty('paused', true);
    await expect(heart).toHaveJSProperty('paused', true);
    expect(await speaking()).toBe(true);
    await page.evaluate(() => {
      const { finishUtterance } = window as unknown as { finishUtterance(): void };
      finishUtterance();
      finishUtterance();
    });
    await expect(status).toHaveText('Done.');
    expect(await speaking()).toBe(false);
    await play(heart);
    await heart.evaluate((audio: HTMLAudioElement) => {
      addEventListener(
        'pagehide',
        () => {
          sessionStorage.setItem('audit-sample-paused', String(audio.paused));
        },
        { once: true },
      );
    });
    await page.goto(siteUrl() + '/blog/');
    expect(await page.evaluate(() => sessionStorage.getItem('audit-sample-paused'))).toBe('true');
    expect(errors).toEqual([]);
  });
}
