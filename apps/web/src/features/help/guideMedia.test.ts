// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Guard the packaged tutorials against missing, mismatched or oversized guide media.
 * Scope: Local paths, binary format markers, captions, transcript metadata and the installer budget.
 * Does NOT belong: Visual review or rendering tests.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HELP_ARTICLES } from './articles';

const folder = join(import.meta.dirname, '../../../public/tutorials');

describe('Offline tutorial media', () => {
  it('ships each referenced poster, video and caption within the media budget', () => {
    const expected: string[] = [];
    let bytes = 0;
    for (const article of HELP_ARTICLES) {
      const media = article.media;
      expect(media, article.id).toBeDefined();
      expect(media.id).toBe(article.id);
      expect(media.caption.trim().length).toBeGreaterThan(10);
      expect(media.alt.trim().length).toBeGreaterThan(10);
      expect(media.transcript.length).toBeGreaterThan(1);
      const files = ['webp', 'mp4', 'vtt'].map((type) => media.id + '.' + type);
      const [poster, video, captions] = files.map((name) => {
        const data = readFileSync(join(folder, name));
        bytes += data.length;
        return data;
      });
      expect(poster?.toString('ascii', 8, 12)).toBe('WEBP');
      expect(video?.toString('ascii', 4, 8)).toBe('ftyp');
      expect(captions?.toString('utf8')).toMatch(/^WEBVTT[\s\S]*\d{2}:\d{2}:\d{2}\.\d{3} --> /);
      expected.push(...files);
    }
    expect(readdirSync(folder).sort()).toEqual(expected.sort());
    expect(bytes).toBeLessThan(8 * 1024 * 1024);
  });
});
