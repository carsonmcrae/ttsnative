// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Make the Features page’s published videos and captions discoverable in static HTML.
 * Scope: Build VideoObject metadata from the shipped media and render its WebVTT text once.
 * Does NOT belong: Recording, playback, hosting, or publishing media.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { escapeHtml } from './releases.mjs';

const videos = [
  {
    id: 'promo',
    name: 'TTSNative in 45 seconds',
    description:
      'A short tour of document reading, sentence highlighting, offline voices and MP3 export.',
    duration: 'PT45S',
    visualSummary:
      'The reader highlights the spoken sentence. The voice list previews the same passage in different voices, and the export screen offers MP3 and WAV. The end card points to ttsnative.com and shows the source startup commands: npm install && npm run dev.',
  },
  {
    id: 'demo',
    name: 'TTSNative reader and voice studio walkthrough',
    description:
      'A recording of the app importing a PDF, reading it aloud, comparing voices, and exporting audio.',
    duration: 'PT2M23S',
    visualSummary:
      'In the reader, use Contents to choose a chapter or select a sentence to jump there. In Voices, use Preview on the Alloy and Kore cards to compare the same passage. In Voice Studio, the reference is a built-in synthetic voice. In Export audio, choose MP3 or WAV and one file or one per chapter.',
  },
];

/** @param {string} vtt */
function captionText(vtt) {
  return vtt
    .trim()
    .split(/\r?\n[\t ]*\r?\n/)
    .flatMap((block) => {
      const lines = block.split(/\r?\n/);
      const timing = lines.findIndex((line) => /^\d[\d:.]+ --> /.test(line));
      return timing < 0 ? [] : [lines.slice(timing + 1).join(' ')];
    })
    .join(' ');
}

/**
 * @param {string} html
 * @param {string} out
 * @param {string} base
 */
export function fillPublicVideos(html, out, base) {
  let result = html;
  const metadata = [];
  for (const video of videos) {
    const stem = 'media/ttsnative-' + video.id;
    const media = stem + '.mp4';
    const thumbnail = stem + '-poster.webp';
    const captions = path.join(out, stem + '-captions.vtt');
    const available = [path.join(out, media), path.join(out, thumbnail), captions].every(
      existsSync,
    );
    const marker = '<!-- transcript:' + video.id + ' -->';
    if (!available) {
      result = result.replace(marker, '');
      continue;
    }
    const transcript = captionText(readFileSync(captions, 'utf8'));
    if (!transcript) throw new Error(video.name + ' has no readable captions.');
    result = result.replace(
      marker,
      '<details><summary aria-label="Read the transcript for ' +
        escapeHtml(video.name) +
        '">Read the transcript</summary><p>' +
        escapeHtml(video.visualSummary) +
        '</p><p>' +
        escapeHtml(transcript) +
        '</p></details>',
    );
    metadata.push({
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: video.name,
      description: video.description,
      duration: video.duration,
      uploadDate: '2026-10-20T09:30:10-05:00', // Commit that first published both videos (6c812a4).
      thumbnailUrl: base + '/' + thumbnail,
      contentUrl: base + '/' + media,
    });
  }
  return result.replace(
    '<!-- discovery:videos -->',
    metadata
      .map((video) => '<script type="application/ld+json">' + JSON.stringify(video) + '</script>')
      .join('\n'),
  );
}
