// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Render searchable public TTSNative guides from verified workflows.
 * Scope: Canonical guide pages, release-conditional guidance and shared in-app Help excerpts.
 * Does NOT belong: Sitemap entries, public hosting, crawler policies or JSON-LD validation.
 */
import { HELP_ARTICLES } from '../../apps/web/src/features/help/articles.ts';
import { escapeHtml } from './releases.mjs';
import { guides } from './guide-content.mjs';

const repo = 'https://github.com/carsonmcrae/ttsnative';
const docs = repo + '/blob/v2.3.0/';
/** @typedef {import("./guide-content.mjs").PublicGuide} PublicGuide */

const guideBase = '%BASE_URL%/guides/';
/** @param {string} version @param {string} body */
const releaseNote = (version, body) =>
  '<!-- if:released-' + version + ' -->' + body + '<!-- /if:released-' + version + ' -->';

/** @param {string} slug */
function article(slug) {
  const guide = guides.find((entry) => entry.slug === slug);
  if (!guide) throw new Error('Unknown public guide ' + slug);
  return guide;
}

/** @param {string[]} items */
function steps(items) {
  return '<ol>' + items.map((item) => '<li>' + escapeHtml(item) + '</li>').join('') + '</ol>';
}

/** @param {import('../../apps/web/src/features/help/articles.ts').HelpMedia} media */
function tutorial(media) {
  const source = '%BASE_URL%/tutorials/' + media.id;
  return (
    '<figure class="shot"><video controls preload="none" poster="' +
    escapeHtml(source + '.webp') +
    '"><source type="video/mp4" src="' +
    escapeHtml(source + '.mp4') +
    '"><track kind="captions" srclang="en" label="English" default src="' +
    escapeHtml(source + '.vtt') +
    '"></video><figcaption>' +
    escapeHtml(media.caption) +
    '</figcaption></figure><details><summary>Transcript and screenshot</summary><img loading="lazy" src="' +
    escapeHtml(source + '.webp') +
    '" alt="' +
    escapeHtml(media.alt) +
    '">' +
    steps([...media.transcript]) +
    '</details>'
  );
}

/** @param {string} id */
function sharedHelp(id) {
  const article = HELP_ARTICLES.find((entry) => entry.id === id);
  if (!article) throw new Error('Unknown in-app Help article ' + id);
  return (
    '<h2>' +
    escapeHtml(article.title) +
    '</h2>' +
    steps([...article.steps]) +
    (article.media ? tutorial(article.media) : '') +
    (article.example ? '<p>' + escapeHtml(article.example) + '</p>' : '')
  );
}

/** @param {NonNullable<PublicGuide['image']>} image */
function figure(image) {
  const file = 'images/' + image.file;
  return (
    '<!-- requires: ' +
    file +
    ' -->' +
    '<figure class="shot"><img src="%BASE_URL%/' +
    file +
    '" alt="' +
    escapeHtml(image.alt) +
    '" width="2880" height="1800" loading="lazy" decoding="async" />' +
    '<figcaption>' +
    escapeHtml(image.caption) +
    '</figcaption></figure><!-- /requires -->'
  );
}

/** @param {PublicGuide} guide */
function guideBody(guide) {
  const notes = guide.detail
    .map(({ heading, text, source, since }) => {
      const note =
        '<h2>' +
        escapeHtml(heading) +
        '</h2><p>' +
        escapeHtml(text) +
        (source
          ? ' <a href="' + escapeHtml(source.href) + '">' + escapeHtml(source.label) + '</a>'
          : '') +
        '</p>';
      return since ? releaseNote(since, note) : note;
    })
    .join('');
  const future =
    (guide.later ? '<p>' + escapeHtml(guide.later) + '</p>' : '') +
    (guide.help ?? []).map(sharedHelp).join('');
  const books = guide.related.map(article).map((item) => ({
    label: item.title,
    href: guideBase + item.slug + '/',
  }));
  const references = guide.links.map(({ label, href }) => ({
    label,
    href: href.startsWith('docs/') ? docs + href : href,
  }));
  const picture = guide.image ? figure(guide.image) : '';
  return (
    '<p>' +
    escapeHtml(guide.audience) +
    '</p><h2>How to get started</h2>' +
    steps(guide.steps) +
    picture +
    notes +
    (future
      ? releaseNote('2.4.0', '<h2>Available in TTSNative 2.4.0 and later</h2>' + future)
      : '') +
    '<h2>Documentation</h2>' +
    linkList(references) +
    '<h2>Related guides</h2>' +
    linkList(books)
  );
}

/** @param {{ label: string, href: string }[]} links */
function linkList(links) {
  return (
    '<ul>' +
    links
      .map(
        ({ label, href }) =>
          '<li><a href="' + escapeHtml(href) + '">' + escapeHtml(label) + '</a></li>',
      )
      .join('') +
    '</ul>'
  );
}

const indexTitle = 'Guides for local text-to-speech';
const indexDescription =
  'Practical guides for reading aloud offline, making audiobooks, assigning character voices, fixing pronunciations and automating local speech.';

function indexBody() {
  return (
    '<ul class="checks">' +
    guides
      .map(
        (guide) =>
          '<li><a href="' +
          guideBase +
          guide.slug +
          '/">' +
          escapeHtml(guide.title) +
          '</a><p>' +
          escapeHtml(guide.description) +
          '</p></li>',
      )
      .join('') +
    '</ul>'
  );
}
/** @param {string} path
 * @param {string} title
 * @param {string} description
 * @param {'article'|'collection'} kind
 * @param {string} body
 */
function page(path, title, description, kind, body) {
  const canonical = '%BASE_URL%/' + path;
  const heading = escapeHtml(title);
  const summary = escapeHtml(description);
  const documentTitle = heading + ' · TTSNative';
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${documentTitle}</title>
    <meta name="description" content="${summary}" />
    <link rel="canonical" href="${canonical}" />
    <meta property="og:type" content="${kind === 'article' ? 'article' : 'website'}" />
    <meta property="og:site_name" content="TTSNative" />
    <meta property="og:title" content="${documentTitle}" />
    <meta property="og:description" content="${summary}" />
    <meta property="og:url" content="${canonical}" />
    <!-- head:shared -->
    <!-- discovery:guide -->
  </head>
  <body>
    <a class="skip" href="#main" tabindex="0">Skip to content</a>
    <main id="main" class="wrap releases">
      <nav aria-label="Guide navigation">
        <a href="%BASE_URL%/">TTSNative</a>
        ${kind === 'article' ? '<span aria-hidden="true"> / </span><a href="' + guideBase + '">All guides</a>' : ''}
      </nav>
      <h1>${heading}</h1>
      <p class="lead">${summary}</p>
      <${kind === 'article' ? 'article' : 'div'} class="release">${body}</${kind === 'article' ? 'article' : 'div'}>
      <footer class="release-pager">
        <!-- if:download --><a class="btn primary" href="%BASE_URL%/install/">Get TTSNative for Windows</a><!-- /if:download -->
        <!-- if:no-download --><a class="btn primary" href="%BASE_URL%/install/#install">Install TTSNative from source</a><!-- /if:no-download -->
        <a href="${repo}">Source and documentation on GitHub</a>
      </footer>
    </main>
  </body>
</html>`;
  return { page: path + 'index.html', html, title, description, kind };
}

export function renderPublicGuides() {
  return [
    page('guides/', indexTitle, indexDescription, 'collection', indexBody()),
    ...guides.map((guide) =>
      page(
        'guides/' + guide.slug + '/',
        guide.title,
        guide.description,
        'article',
        guideBody(guide),
      ),
    ),
  ];
}
