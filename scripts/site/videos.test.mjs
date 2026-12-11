// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Check that public captions and metadata match the recorded media.
 * Scope: Escaped caption text, canonical video URLs, and gracefully omitted unavailable assets.
 * Does NOT belong: Media rendering or tests of the playback software.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fillPublicVideos } from './videos.mjs';

test('uses present media and its captions without adding imaginary videos', () => {
  const out = mkdtempSync(path.join(tmpdir(), 'ttsnative-video-'));
  const media = path.join(out, 'media');
  mkdirSync(media);
  for (const suffix of ['.mp4', '-poster.webp']) {
    writeFileSync(path.join(media, 'ttsnative-promo' + suffix), '');
  }
  writeFileSync(
    path.join(media, 'ttsnative-promo-captions.vtt'),
    'WEBVTT\n\n00:00.000 --> 00:03.000\nVoice < cue > text\n\n00:03.000 --> 00:04.000\nNext sentence.\n',
  );
  const html = fillPublicVideos(
    '<!-- discovery:videos -->\n<!-- transcript:promo --><!-- transcript:demo -->',
    out,
    'https://ttsnative.com',
  );
  assert.match(html, /"@type":"VideoObject"/);
  assert.match(html, /"uploadDate":"2026-10-20T09:30:10-05:00"/);
  assert.match(html, /"contentUrl":"https:\/\/ttsnative\.com\/media\/ttsnative-promo\.mp4"/);
  assert.match(html, /Voice &lt; cue &gt; text Next sentence\./);
  assert.match(html, /aria-label="Read the transcript for TTSNative/);
  assert.match(html, /The reader highlights the spoken sentence/);
  assert.doesNotMatch(html, /00:00|ttsnative-demo|<!-- transcript/);
});

test('the two shipped caption tracks have ordered, bounded cues with the walkthrough speech', () => {
  for (const [id, seconds] of /** @type {const} */ ([
    ['promo', 45],
    ['demo', 143.163],
  ])) {
    const vtt = readFileSync(
      new URL('../../docs/media/ttsnative-' + id + '-captions.vtt', import.meta.url),
      'utf8',
    );
    const cues = [...vtt.matchAll(/^(\d{2}:\d{2}:\d{2}\.\d{3}) --> (\d{2}:\d{2}:\d{2}\.\d{3})/gm)];
    assert.ok(cues.length > 0);
    let previous = 0;
    for (const [, from, to] of cues) {
      assert.ok(from && to);
      const stamp = (/** @type {string} */ value) =>
        value.split(':').reduce((time, part) => time * 60 + Number(part), 0);
      assert.ok(stamp(from) >= previous && stamp(to) > stamp(from) && stamp(to) <= seconds);
      previous = stamp(from);
    }
    if (id === 'demo') {
      assert.doesNotMatch(vtt, /A voice reads the sample passage/);
      assert.match(vtt, /\[Alloy\].*lighthouse keeper/);
      assert.match(vtt, /\[Kore\].*lighthouse keeper/);
      assert.match(vtt, /This is my new reading voice/);
    }
  }
});
