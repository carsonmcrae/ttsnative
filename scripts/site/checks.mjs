// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the static website's discoverability contract before saving a build.
 * Scope: Canonical page ownership, indexability, JSON-LD shape, release markers and local links.
 * Does NOT belong: Making indexing requests or estimating search rankings.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { publicPath } from './discovery.mjs';

const RELEASE_FLAG = /^released-\d+\.\d+\.\d+$/;
const FEATURE_FLAGS = new Set([
  'release',
  'download',
  'no-download',
  'windows-options',
  'preview-download',
  'no-preview-download',
  'older-installers',
  'installer-checksums',
  'installer-signature',
  'store',
  'no-store',
]);
const CRAWLER_TAGS = new Set(['robots', 'googlebot', 'bingbot', 'oai-searchbot', 'perplexitybot']);
const TOKENS =
  /%(?:BASE_URL|ROOT|HOME_SUMMARY|PAGE_[A-Z]+|LATEST_[A-Z]+|WIN_[A-Z]+|STORE_URL|OLDER_INSTALLERS)%/;
const CONDITIONS = /<!--\s*\/?if:\s*([^\s>]+)/g;

/** @param {string} html */
export function checkReleaseFlags(html) {
  for (const match of html.matchAll(CONDITIONS)) {
    const flag = String(match[1]);
    if (!RELEASE_FLAG.test(flag) && !FEATURE_FLAGS.has(flag))
      throw new Error('Unknown website flag: ' + flag);
  }
}

/** @param {string} tag @param {string} name */
function attribute(tag, name) {
  for (const [, key, , value] of tag.matchAll(/\s([\w:-]+)\s*=\s*(["'])(.*?)\2/g)) {
    if (key?.toLowerCase() === name) return value ?? '';
  }
  return '';
}

/** @param {string} html */
function markupWithoutComments(html) {
  // This is a reader for generated source. Keep a separator so neighboring tokens cannot merge.
  const fragments = [];
  let after = 0;
  for (const comment of html.matchAll(/<!--(?:-?>|[\s\S]*?(?:--!?>|$))/g)) {
    fragments.push(html.slice(after, comment.index));
    after = comment.index + comment[0].length;
  }
  fragments.push(html.slice(after));
  return fragments.join(' ');
}

/** @param {string} html */
function headMetadata(html) {
  const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(markupWithoutComments(html))?.[1] ?? '';
  const metas = Array.from(head.matchAll(/<meta\b[^>]*>/gi), ([tag]) => tag);
  return {
    head,
    titles: Array.from(head.matchAll(/<title>([^<]*)<\/title>/gi), (match) => match[1]?.trim()),
    descriptions: metas.filter((tag) => attribute(tag, 'name') === 'description'),
    canonicals: Array.from(head.matchAll(/<link\b[^>]*>/gi), ([tag]) => tag)
      .filter((tag) => attribute(tag, 'rel').toLowerCase() === 'canonical')
      .map((tag) => attribute(tag, 'href')),
    socialUrls: metas
      .filter((tag) => attribute(tag, 'property') === 'og:url')
      .map((tag) => attribute(tag, 'content')),
    noindex: metas.some(
      (tag) =>
        CRAWLER_TAGS.has(attribute(tag, 'name').toLowerCase()) &&
        /(?:^|[\s,])(?:noindex|none)(?=$|[\s,])/i.test(attribute(tag, 'content')),
    ),
    refresh: metas.some((tag) => attribute(tag, 'http-equiv').toLowerCase() === 'refresh'),
  };
}

/** @typedef {{ page: string, html: string, indexing: 'index' | 'alias' | 'excluded', canonical?: string }} SitePage */

/**
 * A video claim needs a real HTTPS or preview URL on the public site and a valid recorded date.
 * @param {{ name?: unknown, description?: unknown, contentUrl?: unknown,
 *   thumbnailUrl?: unknown, uploadDate?: unknown }} video
 * @param {string} canonical
 */
function validVideo(video, canonical) {
  const previews = Array.isArray(video.thumbnailUrl) ? video.thumbnailUrl : [video.thumbnailUrl];
  const local = (/** @type {unknown} */ url) =>
    typeof url === 'string' && new URL(url).origin === new URL(canonical).origin;
  return Boolean(
    typeof video.name === 'string' &&
    video.name.trim() &&
    typeof video.description === 'string' &&
    video.description.trim() &&
    local(video.contentUrl) &&
    previews.length > 0 &&
    previews.every(local) &&
    typeof video.uploadDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(video.uploadDate) &&
    Number.isFinite(Date.parse(video.uploadDate)),
  );
}

/** @param {string} head @param {string} canonical @param {boolean} home */
function discoveryMatches(head, canonical, home) {
  try {
    const scripts = [
      ...head.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script(?=[\t\n\f\r />])[^>]*>/gi),
    ].filter(([, attributes]) => attribute(String(attributes), 'type') === 'application/ld+json');
    if (!scripts.length) return false;
    const graph = scripts.flatMap(([, , source]) => {
      const data = JSON.parse(String(source));
      if (data?.['@context'] !== 'https://schema.org') throw new Error('Invalid JSON-LD context');
      return Array.isArray(data['@graph']) ? data['@graph'] : [data];
    });
    const videos = graph.filter((node) => node?.['@type'] === 'VideoObject');
    if (!videos.every((video) => validVideo(video, canonical))) return false;
    if (home) {
      return ['WebSite', 'SoftwareApplication'].every((type) =>
        graph.some(
          (node) => node?.['@type'] === type && node.url === canonical && node.name === 'TTSNative',
        ),
      );
    }
    return graph.some(
      (node) =>
        ['WebPage', 'TechArticle', 'CollectionPage', 'BlogPosting'].includes(node?.['@type']) &&
        node.url === canonical &&
        node['@id'] === canonical &&
        typeof node.name === 'string' &&
        node.name.trim() !== '' &&
        typeof node.description === 'string' &&
        node.description.trim() !== '',
    );
  } catch {
    return false;
  }
}

/** @param {ReturnType<typeof headMetadata>} meta @param {string} expected @param {boolean} missing */
function standardProblems({ titles, canonicals, socialUrls }, expected, missing) {
  const errors = [];
  if (titles.length !== 1 || !titles[0]) errors.push('expected one nonempty title');
  if (missing ? canonicals.length !== 0 : canonicals.length !== 1 || canonicals[0] !== expected)
    errors.push('incorrect or missing canonical URL');
  if (!missing && (socialUrls.length !== 1 || socialUrls[0] !== expected))
    errors.push('social URL does not match the canonical');
  return errors;
}

/** @param {SitePage} entry @param {string} base */
export function pageProblems({ page, html, indexing, canonical }, base) {
  const meta = headMetadata(html);
  const expected = canonical ?? base + publicPath(page);
  const errors = standardProblems(meta, expected, page === '404.html');
  if (indexing === 'excluded' ? !meta.noindex : meta.noindex || meta.refresh)
    errors.push('indexability does not match the page policy');
  if (indexing === 'index') {
    if (
      meta.descriptions.length !== 1 ||
      !attribute(String(meta.descriptions[0]), 'content').trim()
    )
      errors.push('expected one nonempty meta description');
    if (!discoveryMatches(meta.head, expected, page === 'index.html'))
      errors.push('invalid or missing canonical JSON-LD');
  }
  if ([...html.matchAll(CONDITIONS)].length || TOKENS.test(html))
    errors.push('unresolved website build marker');
  return errors.map((error) => page + ': ' + error);
}

/** @param {string} html */
function references(html) {
  return [
    ...markupWithoutComments(html).matchAll(/\s(href|src|srcset|poster)=(["'])(.*?)\2/gi),
  ].flatMap(([, attr, , value]) =>
    attr?.toLowerCase() === 'srcset'
      ? String(value)
          .split(',')
          .map((candidate) => candidate.trim().split(/\s+/)[0] ?? '')
      : [String(value)],
  );
}

/**
 * Check links and fragment IDs reached from the site's own pages, including from nested paths.
 * @param {string} html @param {string} out @param {string} [base] @param {string} [page]
 */
export function brokenLinks(html, out, base = 'https://site.invalid', page = 'index.html') {
  const root = new URL((base || 'https://site.invalid') + '/');
  const from = new URL(publicPath(page).slice(1), root);
  return references(html).filter((reference) => {
    try {
      const target = new URL(reference, from);
      if (target.origin !== root.origin || /^data:/i.test(reference)) return false;
      if (!target.pathname.startsWith(root.pathname)) return true;
      const route = decodeURIComponent(target.pathname.slice(root.pathname.length));
      const candidate = path.resolve(out, route);
      if (candidate !== out && !candidate.startsWith(out + path.sep)) return true;
      if (!existsSync(candidate)) return true;
      const file = statSync(candidate).isDirectory()
        ? path.join(candidate, 'index.html')
        : candidate;
      if (!existsSync(file) || !statSync(file).isFile()) return true;
      if (!target.hash || !file.endsWith('.html')) return false;
      const id = decodeURIComponent(target.hash.slice(1));
      const content = target.pathname === from.pathname ? html : readFileSync(file, 'utf8');
      return ![...markupWithoutComments(content).matchAll(/\sid=(["'])(.*?)\1/gi)].some(
        (match) => match[2] === id,
      );
    } catch {
      return true;
    }
  });
}

/** @param {SitePage[]} pages @param {string} base */
export function sitemap(pages, base) {
  const seen = new Set();
  const rows = pages
    .filter(({ indexing }) => indexing === 'index')
    .map(({ page }) => {
      const url = base + publicPath(page);
      if (seen.has(url)) throw new Error('Duplicate sitemap entry: ' + url);
      seen.add(url);
      return '  <url><loc>' + url + '</loc></url>';
    });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...rows,
    '</urlset>',
    '',
  ].join('\n');
}

/** @param {{ file: string, size: number }[]} entries */
export function checkPublicAssets(entries) {
  let bytes = 0;
  for (const { file, size } of entries) {
    const name = path.basename(file);
    if (
      /(?:kokoro|ort-wasm|onnxruntime|phonemizer|transformers).*\.(?:m?js|map)$/i.test(name) ||
      /(?:^|[-.])prototype.*\.(?:html|m?js|map)$/i.test(name) ||
      /\.(?:onnx|wasm|bin|safetensors|gguf|tflite)$/i.test(name)
    ) {
      throw new Error('Unapproved model or inference asset in the public build: ' + file);
    }
    if (size > 12_000_000) throw new Error('Review public assets larger than 12 MB: ' + file);
    bytes += size;
  }
  if (bytes > 25_000_000)
    throw new Error('Review Pages bandwidth before exceeding 25 MB per build');
}

/** @param {string[]} sources @param {string} folder @param {string} extensions */
export function referencedMedia(sources, folder, extensions) {
  const ref = new RegExp(
    String.raw`(?:["\s:/])` +
      folder +
      String.raw`/([\w.-]+\.(?:` +
      extensions +
      String.raw`))(?=[?#"\s]|$)`,
    'g',
  );
  return new Set(
    sources.flatMap((html) => [...html.matchAll(ref)].map((match) => String(match[1]))),
  );
}
