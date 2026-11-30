// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Describe TTSNative and its canonical home page to search engines.
 * Scope: Plain HTML metadata and JSON-LD matching the visible, free app and its published links.
 * Does NOT belong: Release eligibility, ranking claims, crawler policies or public submissions.
 */
import { escapeHtml } from './releases.mjs';

const SUMMARY =
  'Free, open-source text-to-speech reader for Windows 11. Read PDFs, EPUB, Word and Markdown aloud with offline voices, highlighting and MP3 export.';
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
    url: home,
    description: SUMMARY,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Windows 11 (64-bit)',
    image: `${home}images/reader-light.png`,
    license: `${REPO_URL}/blob/main/LICENSE`,
    isAccessibleForFree: true,
    sameAs: installer && listing ? [REPO_URL, listing.url] : [REPO_URL],
    offers: {
      '@type': 'Offer',
      price: 0,
      priceCurrency: 'USD',
      url: `${home}#${installer ? 'download' : 'install'}`,
    },
    ...(installer ? { softwareVersion: installer.version, downloadUrl: installer.url } : {}),
  };
  const json = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          '@id': `${home}#website`,
          name: 'TTSNative',
          url: home,
          inLanguage: 'en',
          about: { '@id': app['@id'] },
        },
        app,
      ],
    },
    null,
    2,
  ).replaceAll('<', String.raw`\u003c`);
  return html
    .replaceAll('%APP_SUMMARY%', escapeHtml(SUMMARY))
    .replace(
      '<!-- discovery:home -->',
      () => `<script type="application/ld+json">\n${json}\n</script>`,
    );
}
