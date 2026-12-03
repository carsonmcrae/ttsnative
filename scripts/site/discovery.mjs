// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Describe TTSNative and its canonical home page to search engines.
 * Scope: Canonical documents, factual JSON-LD and independent crawler directives.
 * Does NOT belong: Release eligibility, ranking claims or public submissions.
 */
import { escapeHtml } from './releases.mjs';

const HOME_SUMMARY =
  'Read pasted text aloud for free with browser voices. Get the open-source Windows 11 app for offline PDF and EPUB narration, highlighting, and audio export.';
const APP_SUMMARY =
  'Free, open-source Windows 11 text-to-speech. Read PDFs, EPUBs and Word documents offline with installed voices, follow highlights, and export audio.';
const REPO_URL = 'https://github.com/carsonmcrae/ttsnative';

/**
 * @param {string} html
 * @param {string} base
 * @param {import('./releases.mjs').Installer | null} installer
 * @param {{ url: string } | null} listing
 */
export function fillHomeDiscovery(html, base, installer, listing) {
  const home = `${base}/`;
  const app = {
    '@type': 'SoftwareApplication',
    '@id': `${home}#software`,
    name: 'TTSNative',
    author: { '@id': `${base}/#maintainer` },
    url: home,
    description: APP_SUMMARY,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Windows 11 (64-bit)',
    image: `${home}images/reader-light.webp`,
    license: `${REPO_URL}/blob/main/LICENSE`,
    isAccessibleForFree: true,
    sameAs: installer && listing ? [REPO_URL, listing.url] : [REPO_URL],
    offers: {
      '@type': 'Offer',
      price: 0,
      priceCurrency: 'USD',
      url: `${home}install/`,
    },
    ...(installer ? { softwareVersion: installer.version, downloadUrl: installer.url } : {}),
  };
  return html
    .replaceAll('%HOME_SUMMARY%', escapeHtml(HOME_SUMMARY))
    .replace('<!-- discovery:home -->', () =>
      jsonLd([
        {
          '@type': 'WebSite',
          '@id': `${base}/#website`,
          name: 'TTSNative',
          url: home,
          inLanguage: 'en',
          about: { '@id': app['@id'] },
        },
        app,
        maintainer(base),
      ]),
    );
}

/** @param {string} base */
function maintainer(base) {
  return {
    '@type': 'Person',
    '@id': `${base}/#maintainer`,
    name: 'Carson McRae',
    url: 'https://github.com/carsonmcrae',
  };
}

/** @param {Record<string, unknown>[]} entries */
function jsonLd(entries) {
  const json = JSON.stringify(
    { '@context': 'https://schema.org', '@graph': entries },
    null,
    2,
  ).replaceAll('<', String.raw`\u003c`);
  return `<script type="application/ld+json">\n${json}\n</script>`;
}

/** @param {string} page */
export function publicPath(page) {
  return '/' + (page === 'index.html' ? '' : page.replace(/\/index\.html$/, '/'));
}

/**
 * @param {string} html
 * @param {string} base
 * @param {{ page: string, title: string, description: string, kind?: 'article' | 'collection' | 'blog' }} info
 */
export function fillPageDiscovery(html, base, { page, title, description, kind }) {
  const url = base + publicPath(page);
  const pageTypes = { article: 'TechArticle', collection: 'CollectionPage', blog: 'BlogPosting' };
  const type = kind ? pageTypes[kind] : 'WebPage';
  const authored = type === 'TechArticle' || type === 'BlogPosting';
  const published = /<meta property="article:published_time" content="([^"]+)"/.exec(html)?.[1];
  const image = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];
  const data = jsonLd([
    {
      '@type': type,
      '@id': url,
      url,
      name: title,
      description,
      inLanguage: 'en',
      isPartOf: { '@id': `${base}/#website` },
      about: { '@id': `${base}/#software` },
      ...(authored ? { author: { '@id': `${base}/#maintainer` }, headline: title } : {}),
      ...(type === 'BlogPosting' ? { datePublished: published, image } : {}),
    },
    ...(authored ? [maintainer(base)] : []),
  ]);
  if (html.includes('<!-- discovery:guide -->'))
    return html.replace('<!-- discovery:guide -->', () => data);
  return html.replace('</head>', () => data + '\n  </head>');
}

/**
 * Search crawlers can crawl public pages. Training preferences are independent. Perplexity describes
 * PerplexityBot as a search crawler and publishes no separate training crawler in its documentation.
 * @param {string} base
 */
export function robotsText(base) {
  return [
    'User-agent: *',
    'User-agent: Googlebot',
    'User-agent: Bingbot',
    'User-agent: OAI-SearchBot',
    'User-agent: PerplexityBot',
    'Allow: /',
    '',
    'User-agent: GPTBot',
    'User-agent: Google-Extended',
    'Disallow: /',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
}
