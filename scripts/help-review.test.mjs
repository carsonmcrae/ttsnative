// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Test the advisory Help review findings from a pull request.
 * Scope: UI signal classification, topic mapping, and recognition of matching source evidence.
 * Does NOT belong: User-facing article contents, Git transport, or the release gate.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewHelp } from './help-review.mjs';

const ui = 'apps/web/src/';
const help = ui + 'features/help/';
const tutorials = 'apps/web/public/tutorials/';
const reading = 'reading-and-listening';
const importing = 'importing-documents';

/** @param {string} file @param {string} [patch] @param {string} [status] */
const edit = (file, patch = '', status = 'M') => ({ file, patch, status });

/** @param {string} id @param {string} [step] @param {string} [caption] */
function article(id, step = 'Choose Play.', caption = step) {
  return {
    id,
    title: id,
    summary: 'A local guide.',
    target: id === reading ? 'playback' : 'uploads',
    steps: [step],
    media: { id, alt: 'An illustration', caption, transcript: [caption] },
  };
}

/** @param {ReturnType<typeof article>[]} items */
const articleFile = (items) => JSON.stringify({ articles: items });

test('ignores small style adjustments and excludes tests and generated files', () => {
  const reports = reviewHelp(
    [
      edit(
        ui + 'features/player/PlayerBar.tsx',
        [
          '--- a/PlayerBar.tsx',
          '+++ b/PlayerBar.tsx',
          '-<Button className="mt-2" aria-label="Play">Play</Button>',
          '+<Button className="mt-3" aria-label="Play">Play</Button>',
        ].join('\n'),
      ),
      edit(ui + 'features/player/playerDock.css', '-  margin: 1rem;\n+  margin: 2rem;'),
      edit(ui + 'styles/index.css', '-  padding: 1px;\n+  padding: 2px;'),
      edit(ui + 'features/player/player.test.tsx', '+<Button title="Resume">', 'A'),
      edit(ui + 'features/reader/ReaderPage.gen.tsx', '+<Button title="Resume">', 'A'),
      edit(ui + 'features/player/fixtures/item.tsx', '+<Button>', 'A'),
      edit(ui + 'features/music/engine.ts', '+engine.observe()', 'A'),
      edit(ui + 'features/other/SmallSetting.tsx', '+<Button>Show this setting</Button>', 'A'),
      edit('tests/e2e/player.spec.ts', '+await play()', 'A'),
    ],
    () => assert.fail('no evidence is read when there is no affected guide'),
  );
  assert.deepEqual(reports, []);
});

test('maps small label, action, and navigation changes; unrelated article edits do not count', () => {
  const reports = reviewHelp(
    [
      edit(ui + 'features/player/PlayerBar.tsx', '-aria-label="Close"\n+aria-label="Close reader"'),
      edit(
        ui + 'features/library/UploadArea.tsx',
        '-<Button>Upload files</Button>\n+<Button>Upload documents</Button>',
      ),
      edit(ui + 'features/voices/VoiceCard.tsx', '-to="/settings"\n+to="/settings#engines"'),
      edit(help + 'article-content.json'),
      edit(tutorials + 'voices.mp4'),
    ],
    (side, file) =>
      file === help + 'article-content.json'
        ? articleFile([article(reading), article(importing), article('voice-studio', side)])
        : null,
  );
  assert.deepEqual(
    reports.map(({ id }) => id),
    [importing, reading, 'voices', 'scanned-pdfs'],
  );
  const reader = reports.find(({ id }) => id === reading);
  assert.equal(reader?.written, false);
  assert.deepEqual(reader?.mediaEdits, []);
  assert.deepEqual(reports.find(({ id }) => id === 'voices')?.mediaEdits, [
    tutorials + 'voices.mp4',
  ]);
});

test('reports broad styles once for shared layout and aggregates mapped UI changes', () => {
  const patch = Array.from({ length: 13 }, (_, index) => `+.rule-${index} { margin: 1px; }`).join(
    '\n',
  );
  const reports = reviewHelp(
    [
      edit(ui + 'styles/index.css', patch),
      edit(ui + 'app/AppShell.tsx', patch),
      edit(ui + 'features/player/playerDock.css', patch),
      edit(ui + 'features/player/PlayerBar.tsx', patch),
    ],
    () => null,
  );
  assert.deepEqual(
    reports.map(({ title, controlsChanged, lines }) => [title, controlsChanged, lines]),
    [
      ['App navigation and shared layout', false, 26],
      [reading, false, 26],
    ],
  );
});

test('gives one general recommendation for larger UI changes with no dedicated mapping', () => {
  const patch = Array.from(
    { length: 30 },
    (_, index) => `+<section aria-label="Section ${index}">`,
  ).join('\n');
  const reports = reviewHelp(
    [
      edit(ui + 'features/new-panel/NewPanel.tsx', patch, 'A'),
      edit(ui + 'features/new-menu/NewMenu.tsx', '+<Button>Open menu</Button>', 'A'),
    ],
    () => null,
  );
  assert.equal(reports.length, 1);
  assert.equal(reports[0]?.title, 'App navigation and shared layout');
  assert.equal(reports[0]?.shared, true);
  assert.equal(reports[0]?.lines, 31);
});

test('maps shared search and the current imported music, storage and backup settings paths', () => {
  const renamed = '-aria-label="Old"\n+aria-label="New"';
  const reports = reviewHelp(
    [
      edit(ui + 'features/discovery/GlobalSearch.tsx', renamed),
      edit(ui + 'features/imported-media/ImportedMediaPanel.tsx', renamed),
      edit(ui + 'features/settings/StoragePanel.tsx', renamed),
      edit(ui + 'features/settings/BackupRecovery.tsx', renamed),
    ],
    () => null,
  );
  assert.deepEqual(
    reports.map(({ id }) => id),
    [importing, reading, 'managing-storage', 'backup-recovery'],
  );
  assert.ok(reports[1]?.guides.includes('docs/wiki/Background-Music.md'));
  assert.ok(reports[3]?.guides.includes('docs/guides/data-safety.md'));
});

test('maps Writing desk and optional setup to their guide without using the global fallback', () => {
  const patch = '-aria-label="Old"\n+aria-label="New"';
  const reports = reviewHelp(
    [
      edit(ui + 'features/manuscripts/ManuscriptEditor.tsx', patch),
      edit(ui + 'features/assistant/AssistantLauncher.tsx', patch),
      edit(ui + 'features/settings/OptionalComponentsSection.tsx', patch),
      edit('docs/guides/writing-desk.md'),
    ],
    () => null,
  );
  assert.equal(reports.length, 1);
  assert.equal(reports[0]?.id, importing);
  assert.equal(reports[0]?.shared, false);
  assert.deepEqual(reports[0]?.guideEdits, ['docs/guides/writing-desk.md']);
});

test('finds relevant article, lesson, target, captions and guide edits while ignoring removals and unrelated guides', () => {
  const reports = reviewHelp(
    [
      edit(ui + 'features/player/ClosePlayer.tsx', '+  <Button>Close reader</Button>', 'A'),
      edit(help + 'article-content.json'),
      edit(tutorials + reading + '.vtt'),
      edit(tutorials + reading + '.mp4', '', 'D'),
      edit('docs/wiki/Reading-Documents.md'),
      edit('docs/wiki/Installation.md'),
    ],
    (side, file) => {
      if (file === help + 'article-content.json')
        return articleFile([article(reading, side, 'Caption ' + side)]);
      if (file === help + 'WalkthroughProvider.tsx')
        return (
          "export const LESSONS = [\n  {\n    description: '" +
          side +
          "',\n    article: 'reading-and-listening',\n  },\n];"
        );
      if (file === help + 'articles.ts')
        return (
          'export const GUIDE_TARGETS = {\n  playback: {\n    route: "/' + side + '",\n  },\n};'
        );
      return null;
    },
  );
  const [report] = reports;
  assert.equal(report?.id, reading);
  assert.equal(report?.written, true);
  assert.equal(report?.targetUpdated, true);
  assert.equal(report?.lessonUpdated, true);
  assert.equal(report?.transcriptUpdated, true);
  assert.deepEqual(report?.mediaEdits, [tutorials + reading + '.vtt']);
  assert.deepEqual(report?.guideEdits, ['docs/wiki/Reading-Documents.md']);
});

test('treats removals and replacements of mapped production components as review signals', () => {
  const reports = reviewHelp(
    [
      edit(ui + 'features/reader/DocumentExportDialog.tsx', '', 'D'),
      edit(tutorials + 'editing-documents.vtt', '', 'D'),
      edit('docs/wiki/Exporting-Audio.md', '', 'D'),
    ],
    () => null,
  );
  assert.deepEqual(
    reports.map(({ id }) => id),
    ['audiobook-exports', 'editing-documents'],
  );
  assert.ok(
    reports.every(
      ({ controlsChanged, written, mediaEdits, guideEdits }) =>
        controlsChanged && !written && !mediaEdits.length && !guideEdits.length,
    ),
  );
});
