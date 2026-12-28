// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Account for each native client before adding a feature.
 * Scope: Check feature declarations during pull request review.
 * Does NOT belong: Rewriting older releases or assuming build success implies feature parity.
 */

import { parseNotes } from '../lib/notes-format.mjs';
export const nativeClients = ['macos', 'ios', 'android'];
/** @param {string} file @param {string} text @param {string[]} paths */
export function deliveryProblems(file, text, paths) {
  const { fields, sections } = parseNotes(text);
  if (!sections.new?.length) return [];
  const problems = [];
  for (const platform of nativeClients) {
    const value = fields[platform] ?? '';
    if (/^limited: (?!TODO)\S.+/i.test(value)) continue;
    if (value !== 'changed') {
      problems.push(file + ' needs ' + platform + ' set to changed or limited with a reason.');
      continue;
    }
    const supports =
      platform === 'macos'
        ? /^apps\/(?:desktop|web|server|chatterbox-worker)\//
        : new RegExp(
            '^apps/(?:mobile/(?:src/|index\\.html$|' +
              (platform === 'android' ? 'android(?:-play)?' : 'ios') +
              '/)|web/src/lib/)',
          );
    if (!paths.some((path) => supports.test(path)))
      problems.push(
        file +
          ' declares ' +
          platform +
          ' changed but has no applicable implementation. Include it or explain the limitation.',
      );
  }
  return problems;
}
