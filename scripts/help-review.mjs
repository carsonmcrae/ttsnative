// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Point UI pull requests to the Help articles and tutorials their changes may affect.
 * Scope: A local, advisory Git review of mapped controls, navigation and larger UI diffs.
 * Does NOT belong: Declaring that a guide is accurate, regenerating media or blocking a release.
 */
import { pathToFileURL } from 'node:url';
import { changedFiles, fileAt, git } from './lib/git.mjs';

const WEB = 'apps/web/src/';
const HELP = WEB + 'features/help/';
const ARTICLE_CONTENT = HELP + 'article-content.json';
const GUIDE_TARGETS = HELP + 'articles.ts';
const WALKTHROUGH = HELP + 'WalkthroughProvider.tsx';
const TUTORIALS = 'apps/web/public/tutorials/';
const BROAD_LINES = 24;

/** @type {readonly {id: string, label?: string, sources: RegExp, guides: readonly string[], demo?: string}[]} */
const TOPICS = [
  {
    id: 'importing-documents',
    label: 'App navigation and shared layout',
    sources:
      /^(?:app\/(?:App|DesktopTitleBar)|components\/ui\/(?:Dialog|Layout|SearchFilters)|features\/discovery\/(?:GlobalSearch|searchRoutes)|styles\/)/,
    guides: ['docs/wiki/Getting-Started.md', 'docs/wiki/Keyboard-Shortcuts.md'],
  },
  {
    id: 'importing-documents',
    sources:
      /^features\/library\/(?:Library|DocumentCard|UploadArea|WebPageDialog|ShareTargetPage)/,
    guides: ['docs/wiki/Getting-Started.md', 'docs/wiki/Reading-Documents.md'],
  },
  {
    id: 'importing-documents',
    label: 'Writing and optional setup',
    sources:
      /^features\/(?:manuscripts\/|assistant\/|library\/MarkdownReview|settings\/OptionalComponents)/,
    guides: ['docs/guides/writing-desk.md', 'docs/wiki/Reading-Documents.md'],
  },
  {
    id: 'reading-and-listening',
    sources:
      /^features\/(?:player\/|bookmarks\/|music\/|sfx\/|mixer\/|imported-media\/|reader\/(?:ReaderPage|ReaderParts|ReaderPanels|SectionNav|SearchDialog|DocumentText|ReadingExperience))/,
    guides: [
      'docs/wiki/Reading-Documents.md',
      'docs/wiki/Keyboard-Shortcuts.md',
      'docs/wiki/Background-Music.md',
      'docs/wiki/Sound-Effects.md',
    ],
  },
  {
    id: 'dialogue-tags',
    sources: /^features\/(?:settings\/DialogueSection|reader\/CastReview)/,
    guides: ['docs/wiki/Reading-Documents.md'],
  },
  {
    id: 'character-casting',
    sources: /^features\/reader\/(?:Cast|Character|ReaderPanels|SectionReadingDetails)/,
    guides: ['docs/wiki/Reading-Documents.md'],
  },
  {
    id: 'pronunciations',
    sources: /^features\/(?:pronunciation\/|reader\/DocumentText)/,
    guides: ['docs/wiki/Reading-Documents.md', 'docs/wiki/Settings-and-Models.md'],
  },
  {
    id: 'audiobook-exports',
    sources:
      /^features\/(?:exports\/|reader\/(?:Export|DocumentExportDialog|AudiobookDetails)|library\/BatchExport)/,
    guides: ['docs/wiki/Exporting-Audio.md'],
  },
  {
    id: 'voices',
    sources: /^features\/(?:voices\/|engines\/)/,
    guides: ['docs/wiki/Voices.md', 'docs/wiki/Settings-and-Models.md'],
  },
  {
    id: 'voice-studio',
    sources: /^features\/studio\//,
    guides: ['docs/wiki/Voice-Studio.md'],
  },
  {
    id: 'scanned-pdfs',
    sources: /^features\/library\/(?:PdfReview|UploadArea)/,
    guides: ['docs/wiki/Getting-Started.md', 'docs/wiki/Reading-Documents.md'],
  },
  {
    id: 'editing-documents',
    sources: /^features\/reader\/(?:Document(?:Comments|Edit|History|Export)|ReaderDocumentTools)/,
    guides: ['docs/wiki/Reading-Documents.md'],
  },
  {
    id: 'appearance-and-highlighting',
    sources:
      /^features\/(?:settings\/(?:PreferenceSections|SettingsPage)|reader\/(?:DocumentText|SentenceStyling))/,
    guides: ['docs/wiki/Settings-and-Models.md'],
  },
  {
    id: 'included-books',
    sources: /^features\/(?:explore\/|settings\/IncludedBooksSection|library\/LibraryTabs)/,
    guides: ['docs/wiki/Reading-Documents.md'],
  },
  {
    id: 'phone-and-tablet',
    sources: /^features\/(?:lan\/|settings\/Lan)/,
    guides: ['docs/wiki/Other-Devices.md'],
  },
  {
    id: 'automation-and-privacy',
    sources: /^features\/(?:agent\/|settings\/SpeechApi)/,
    guides: ['docs/wiki/Privacy-and-Security.md', 'docs/guides/agent-automation.md'],
  },
  {
    id: 'managing-storage',
    sources: /^features\/(?:settings\/Storage|imported-media\/)/,
    guides: ['docs/guides/data-safety.md', 'docs/wiki/Settings-and-Models.md'],
  },
  {
    id: 'backup-recovery',
    sources: /^features\/settings\/(?:BackupRecovery|PortableBackups)/,
    guides: ['docs/guides/data-safety.md'],
    demo: 'docs/media/backup-recovery',
  },
];

/**
 * @typedef {{file: string, status: string, patch?: string}} Change
 * @typedef {{id: string, title: string, summary: string, steps: string[], target: string,
 *   example?: string, troubleshooting?: string[],
 *   media?: {id: string, alt: string, caption: string, transcript: string[]}}} Article
 * @typedef {(side: 'base' | 'head', file: string) => string | null} ReadVersion
 */

/** @param {string} file */
function uiPath(file) {
  return file.startsWith(WEB) &&
    (/\.(?:tsx|css)$/.test(file) || /\/(?:views|stylingLabels|searchRoutes)\.ts$/.test(file)) &&
    !(/\.(?:test|spec|gen|stories)\./.test(file) || /\/(?:fixtures|test|generated)\//.test(file))
    ? file.slice(WEB.length)
    : '';
}

const CONTROL =
  /\b(?:aria-label|title|label|description|placeholder|href|to|path|disabled|hidden|onClick|onSubmit|onOpenChange)\s*[=:]/;
const NAVIGATION = /\b(?:navigate|setSearchParams)\s*\(/;
const ELEMENT = /<(?:Button|IconButton|Dialog|Link|NavLink|Tab|a|button|input|select|summary)\b/;
const VISIBLE_TEXT = />\s*[\p{L}\p{N}][^<>{}]*<|^[\p{Lu}\d][\p{L}\p{M}\d .,’'!?…–—()&:/-]*$/u;
const STYLE = /(?:^|\s)(?:className|style)\s*=\s*(?:"[^"]*"|'[^']*'|\{[^{}]*\})/g;

/** @param {string} text */
function compact(text) {
  return text.trim().replace(/\s+/g, ' ');
}

/** @param {string[]} lines */
function controls(lines) {
  return lines
    .map((line) => compact(line.replace(STYLE, '')))
    .filter(
      (line) =>
        CONTROL.test(line) ||
        NAVIGATION.test(line) ||
        ELEMENT.test(line) ||
        VISIBLE_TEXT.test(line),
    )
    .join('\n');
}

/** @param {Change} change */
function assessUI({ file, status, patch = '' }) {
  const source = uiPath(file);
  /** @type {string[]} */
  const before = [];
  /** @type {string[]} */
  const after = [];
  for (const raw of patch.split('\n')) {
    if (!/^[+-](?![+-]{2})/.test(raw)) continue;
    const line = raw.slice(1).trim();
    if (line && !line.startsWith('//') && !line.startsWith('/*') && !line.startsWith('*')) {
      (raw.startsWith('+') ? after : before).push(line);
    }
  }
  const lines = Math.max(before.length, after.length);
  const control =
    /\.tsx?$/.test(source) &&
    (status === 'A' || status === 'D' || controls(before) !== controls(after));
  return { file, source, lines, control };
}

/** @param {string | null} text */
function articles(text) {
  const content = /** @type {{articles: Article[]}} */ (JSON.parse(text ?? '{"articles":[]}'));
  return new Map(content.articles.map((article) => [article.id, article]));
}

/** @param {Article | undefined} article */
function articleText(article) {
  return (
    article &&
    JSON.stringify([
      article.title,
      article.summary,
      article.steps,
      article.target,
      article.example,
      article.troubleshooting,
    ])
  );
}

/** @param {string | null} source */
function lessons(source) {
  const blocks = (source ?? '').matchAll(/^ {2}\{\r?\n([\s\S]*?)^ {2}\},/gm);
  return new Map(
    Array.from(blocks, ([, entry = '']) => [
      /\barticle:\s*['"]([^'"]+)['"]/.exec(entry)?.[1],
      compact(entry),
    ]),
  );
}

/** @param {string | null} source */
function targets(source) {
  const entries = (source ?? '').matchAll(/^ {2}([\w-]+):\s*(\{[^{}]*\})/gm);
  return new Map(Array.from(entries, ([, key, value = '']) => [key, compact(value)]));
}

/** @param {string | undefined} before @param {string | undefined} after */
function updatedRecord(before, after) {
  return after !== undefined && before !== after;
}

/** @param {Set<string>} files @param {readonly string[]} stems */
function changedMedia(files, stems) {
  return stems.flatMap((stem) =>
    ['.vtt', '.mp4', '.webp', '.png']
      .map((extension) => stem + extension)
      .filter((file) => files.has(file)),
  );
}

/**
 * @param {readonly Change[]} changes
 * @param {ReadVersion} readVersion
 */
export function reviewHelp(changes, readVersion) {
  const assessed = changes.filter(({ file }) => uiPath(file)).map(assessUI);
  const unmapped = assessed.filter(
    ({ source }) => !TOPICS.some((topic) => topic.sources.test(source)),
  );
  const affected = TOPICS.flatMap((topic) => {
    const matched = assessed.filter(({ source }) => topic.sources.test(source));
    const inputs = topic.label ? [...matched, ...unmapped] : matched;
    const controlsChanged = matched.some(({ control }) => control);
    const lines = inputs.reduce((sum, input) => sum + input.lines, 0);
    return controlsChanged || lines >= BROAD_LINES
      ? [{ topic, inputs, controlsChanged, lines }]
      : [];
  });
  if (affected.length === 0) return [];
  const remainingFiles = new Set(
    changes.filter(({ status }) => status !== 'D').map(({ file }) => file),
  );
  const baseArticles = articles(readVersion('base', ARTICLE_CONTENT));
  const headArticles = articles(readVersion('head', ARTICLE_CONTENT));
  const baseLessons = lessons(readVersion('base', WALKTHROUGH));
  const headLessons = lessons(readVersion('head', WALKTHROUGH));
  const baseTargets = targets(readVersion('base', GUIDE_TARGETS));
  const headTargets = targets(readVersion('head', GUIDE_TARGETS));
  return affected.map(({ topic, inputs, controlsChanged, lines }) => {
    const before = baseArticles.get(topic.id);
    const after = headArticles.get(topic.id);
    const target = after?.target ?? '';
    const current = after ?? before;
    const tutorial = TUTORIALS + (current?.media?.id ?? topic.id);
    return {
      id: topic.id,
      title: topic.label ?? current?.title ?? topic.id,
      shared: Boolean(topic.label),
      controlsChanged,
      lines,
      files: inputs.map(({ file }) => file),
      written: updatedRecord(articleText(before), articleText(after)),
      targetUpdated: updatedRecord(baseTargets.get(target), headTargets.get(target)),
      lessonUpdated: updatedRecord(baseLessons.get(topic.id), headLessons.get(topic.id)),
      transcriptUpdated: updatedRecord(JSON.stringify(before?.media), JSON.stringify(after?.media)),
      mediaEdits: changedMedia(remainingFiles, topic.demo ? [tutorial, topic.demo] : [tutorial]),
      guides: topic.guides,
      guideEdits: topic.guides.filter((file) => remainingFiles.has(file)),
      tutorial,
    };
  });
}

/** @param {string} message */
function annotationText(message) {
  return message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

/** @param {ReturnType<typeof reviewHelp>[number]} report */
function reportReview(report) {
  const matched = [
    report.written && 'in-app article text',
    report.targetUpdated && 'live guide target',
    report.lessonUpdated && 'walkthrough lesson',
    report.transcriptUpdated && 'tutorial transcript or description',
    ...report.mediaEdits,
  ].filter(Boolean);
  const tutorialChanged =
    report.transcriptUpdated || report.mediaEdits.some((file) => /\.(?:vtt|mp4)$/.test(file));
  const level = !report.shared && report.written && tutorialChanged ? 'notice' : 'warning';
  const reason = report.controlsChanged
    ? 'Controls or visible wording changed'
    : `Broader UI edits (${report.lines} lines)`;
  const evidenceLabel = report.shared ? 'Reference edits' : 'Matching edits';
  const evidence = matched.length
    ? ` ${evidenceLabel}: ${matched.join(', ')}.`
    : ' No matching Help or tutorial edits found.';
  const related = report.guideEdits.length
    ? ` Related guide files changed: ${report.guideEdits.join(', ')}.`
    : '';
  const message = `${reason} in ${report.files.map((file) => file.slice(WEB.length)).join(', ')}. Review ${report.title} (/help/${report.id}), ${report.guides.join(', ')} and ${report.tutorial}.*.${evidence}${related}`;
  console.log(
    process.env.GITHUB_ACTIONS === 'true'
      ? `::${level} title=Help and tutorial review::${annotationText(message)}`
      : `[${level}] ${message}`,
  );
}

/** @param {string[]} args */
function main(args) {
  const base = args.length === 0 ? 'origin/main' : args[1];
  if (!base || args.length > 2 || (args.length > 0 && args[0] !== '--base')) {
    console.error('Usage: npm run help:review -- --base <branch-or-commit>');
    process.exitCode = 2;
    return;
  }
  const mergeBase = git(['merge-base', '--', base, 'HEAD']);
  if (!mergeBase) {
    console.error(
      `Help review could not find a merge base for ${base}. Fetch its Git history and retry.`,
    );
    process.exitCode = 2;
    return;
  }
  const changes = changedFiles(mergeBase).map((change) => ({
    ...change,
    patch: uiPath(change.file)
      ? (git([
          'diff',
          '--unified=0',
          '--no-color',
          '--no-ext-diff',
          '--no-textconv',
          mergeBase,
          'HEAD',
          '--',
          change.file,
        ]) ?? '')
      : '',
  }));
  const reports = reviewHelp(changes, (side, file) =>
    fileAt(side === 'base' ? mergeBase : 'HEAD', file),
  );
  if (reports.length === 0) {
    console.log('Help review found no meaningful changes in the mapped UI.');
    return;
  }
  reports.forEach(reportReview);
  console.log(
    'Advisory. Review the affected instructions and recording manually. Run npm run help:review -- --base origin/main locally.',
  );
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2));
}
