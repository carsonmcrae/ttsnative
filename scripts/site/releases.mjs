// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The website's Windows download, latest-version link and release history, from published
 *   releases only.
 * Scope: Finds verified Windows installers on GitHub for the latest release and earlier versions;
 *   fills the download sections with their versions, sizes and dates and the footer with the latest
 *   release, keeping or dropping `<!-- if:… -->` blocks; and renders the release history from
 *   docs/releases/ as one page per version (releases/<version>/) plus the index (releases.html).
 *   Local previews link to the live download page.
 * Does NOT belong: The rest of the site build (build-site.mjs) or the notes' format (lib/releases.mjs).
 */
import { formatDate } from '../lib/releases.mjs';
import { compareVersions, isStable } from '../lib/semver.mjs';
import { directSourceDigest } from '../release/published-windows.mjs';
import { renderConditions } from './conditions.mjs';

const REPO = 'carsonmcrae/ttsnative';
const RELEASE_API = `https://api.github.com/repos/${REPO}/releases`;
const RECENT_INSTALLERS = 3;
const LIVE_DOWNLOAD = 'https://ttsnative.com/download/';
/** The marker in site/releases.html, with the indentation before it. */
const HISTORY_MARKER = / *<!-- release-history -->/;

/**
 * @typedef {{ version: string, url: string, size: number, date: string, checksums: string | null, signature?: string | null }} Installer
 * @typedef {{ name: string, size: number, browser_download_url: string, digest?: string }} GitHubAsset
 * @typedef {{ tag_name: string, draft: boolean, prerelease: boolean, published_at: string, assets: GitHubAsset[] }} GitHubRelease
 * @typedef {import('../lib/releases.mjs').Release} Release
 * @typedef {{ file: string, selected: number, title: string, description: string, canonical: string }} ReleasePage
 */

/** @param {string} text */
export function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Keep `<!-- if:name -->…<!-- /if:name -->` blocks whose flag is true, drop those whose flag is false
 * (with the indentation before them), and leave unknown wrappers for a later pass. Children are
 * decided even inside an unknown wrapper, so nested published features survive the release filter.
 * @param {string} html
 * @param {Record<string, boolean>} flags
 */
export function applyConditions(html, flags) {
  return renderConditions(html, (name) => (Object.hasOwn(flags, name) ? flags[name] : undefined));
}

/**
 * Flags for `<!-- if:released-X.Y.Z -->` blocks: a feature card for a version goes on the site only once
 * that version is published, so the site never advertises what the released app lacks. `known` are
 * every version with notes in docs/releases; `released` those published (all of them in a local build).
 * @param {string[]} known
 * @param {string[]} released
 */
export function releasedFlags(known, released) {
  return Object.fromEntries(
    known.map((version) => [`released-${version}`, released.includes(version)]),
  );
}

/**
 * Drops every `<!-- if:released-X.Y.Z -->` block that is still undecided: a version with no notes yet
 * (the next release, before `release:prepare`) is by definition not released, so its blocks must go
 * rather than stay for "a later pass". Run after `applyConditions` with `releasedFlags`.
 * @param {string} html
 */
export function dropUnreleased(html) {
  return renderConditions(html, (name) => (/^released-[0-9.]+$/.test(name) ? false : undefined));
}

/**
 * The opposite, for local builds: keeps the undecided blocks (markers removed) so a card for the
 * next version can be checked for layout before its notes exist.
 * @param {string} html
 */
export function keepUnreleased(html) {
  return renderConditions(html, (name) => (/^released-[0-9.]+$/.test(name) ? true : undefined));
}

const HEAD_MARK = '<!-- head:shared -->';

/**
 * The partial without the header comment it opens with (its Purpose and Scope, like every file here).
 * Only that first comment is cut, by position, so the rest of the partial goes in exactly as written.
 * @param {string} shared
 */
function partialBody(shared) {
  const text = shared.trimStart();
  if (!text.startsWith('<!--')) return text;
  const end = text.indexOf('-->');
  if (end === -1) throw new Error('site/partials/head.html: the header comment is never closed.');
  return text.slice(end + '-->'.length);
}

/**
 * Puts the head every page shares (site/partials/head.html: social image, card type, theme colours,
 * icons, stylesheets) where a page says `<!-- head:shared -->`, indented like the mark, with `%ROOT%`
 * pointing at the site root from that page's folder so a local build opens from disk at any depth.
 * A page without the mark (404.html) is left alone.
 * @param {string} html
 * @param {string} shared the partial
 * @param {string} page the page's path in the site, e.g. releases/2.0.0/index.html
 */
export function fillHead(html, shared, page) {
  const at = html.indexOf(HEAD_MARK);
  if (at === -1) return html;
  const indent = /[ \t]*$/.exec(html.slice(0, at))?.[0] ?? '';
  const root = '../'.repeat(page.split('/').length - 1);
  const lines = partialBody(shared)
    .trim()
    .split('\n')
    .map((line) => line.replaceAll('%ROOT%', root));
  return html.replace(HEAD_MARK, lines.join(`\n${indent}`));
}

/** @param {number} bytes */
function formatSize(bytes) {
  return `${Math.round(bytes / 1_048_576)} MB`;
}

/** @param {string} version */
function installerName(version) {
  return `TTSNative-Setup-${version}.exe`;
}

/** @param {string} version */
function releaseUrl(version) {
  return `https://github.com/${REPO}/releases/tag/v${version}`;
}

/**
 * A local preview links to the public download page without filling in installer metadata.
 * @param {string} html
 * @param {Installer | null} installer
 * @param {boolean} preview
 */
export function fillDownload(html, installer, preview = false) {
  const kept = applyConditions(html, {
    download: Boolean(installer),
    'no-download': !installer,
    'windows-options': preview || Boolean(installer),
    'preview-download': preview,
    'no-preview-download': !preview,
    'installer-checksums': Boolean(installer?.checksums),
    'installer-signature': Boolean(installer?.signature),
  });
  if (preview) return kept.replaceAll('%WIN_URL%', LIVE_DOWNLOAD);
  if (!installer) return kept;
  return kept
    .replaceAll('%WIN_VERSION%', escapeHtml(installer.version))
    .replaceAll('%WIN_URL%', escapeHtml(installer.url))
    .replaceAll('%WIN_SIZE%', formatSize(installer.size))
    .replaceAll('%WIN_DATE%', escapeHtml(formatDate(installer.date)))
    .replaceAll('%WIN_RELEASE%', releaseUrl(escapeHtml(installer.version)))
    .replaceAll('%WIN_SUMS%', escapeHtml(installer.checksums ?? releaseUrl(installer.version)))
    .replaceAll('%WIN_SIG%', escapeHtml(installer.signature ?? ''));
}

/** @param {Installer} installer */
function renderInstaller(installer) {
  const version = escapeHtml(installer.version);
  const release = releaseUrl(version);
  const checksums = installer.checksums
    ? ` · <a href="${escapeHtml(installer.checksums)}">${version} SHA-256 checksums</a>`
    : '';
  const signature = installer.signature
    ? ` · <a href="${escapeHtml(installer.signature)}">${version} updater signature</a>`
    : '';
  return `<li><a href="${escapeHtml(installer.url)}">${installerName(version)}</a> · ${formatSize(installer.size)} · ${escapeHtml(formatDate(installer.date))} · <a href="${release}">${version} release notes</a>${checksums}${signature}</li>`;
}

/**
 * Renders earlier installers with their own release notes and checksum links.
 * @param {string} html
 * @param {Installer[]} installers
 */
export function fillOlderInstallers(html, installers) {
  return applyConditions(html, { 'older-installers': installers.length > 0 }).replaceAll(
    '%OLDER_INSTALLERS%',
    () => installers.map(renderInstaller).join('\n'),
  );
}

/**
 * "TTSNative 2.1.0", or the name a version was released under ("Local TTS 2.0.0").
 * @param {Release} release
 */
function releaseName(release) {
  return `${release.publishedAs ?? 'TTSNative'} ${release.version}`;
}

/**
 * A version's own page, relative to the site root (a folder, so the address needs no file name).
 * @param {string} version
 */
function releasePath(version) {
  return `releases/${version}/`;
}

/** @param {Release} release */
const pageUrl = (release) => `%BASE_URL%/${releasePath(release.version)}`;

/**
 * The footer's link to the latest release, or nothing before the first one.
 * @param {string} html
 * @param {Release | null} latest
 */
export function fillLatest(html, latest) {
  const kept = applyConditions(html, { release: latest !== null });
  if (!latest) return kept;
  return kept
    .replaceAll('%LATEST_VERSION%', () => escapeHtml(latest.version))
    .replaceAll('%LATEST_NAME%', () => escapeHtml(releaseName(latest)))
    .replaceAll('%LATEST_DATE%', () => escapeHtml(formatDate(latest.date)))
    .replaceAll('%LATEST_PATH%', () => pageUrl(latest));
}

/**
 * The list of every version, the selected one marked as the current page.
 * @param {Release[]} releases newest first
 * @param {number} selected
 */
function renderIndex(releases, selected) {
  const items = releases.map((release, index) => {
    const current = index === selected ? ' aria-current="page"' : '';
    const latest = index === 0 ? ' <small>Latest</small>' : '';
    return `          <li><a href="${pageUrl(release)}"${current}>${escapeHtml(releaseName(release))}${latest}</a></li>`;
  });
  return `      <nav class="release-index" aria-label="Versions">
        <h2>Versions</h2>
        <ol>
${items.join('\n')}
        </ol>
      </nav>`;
}

/**
 * The way to the versions around the selected one, or why there is none.
 * @param {Release | undefined} older
 * @param {Release | undefined} newer
 */
function renderPager(older, newer) {
  const back = older
    ? `<a href="${pageUrl(older)}" rel="prev"><span aria-hidden="true">←</span> Older: ${escapeHtml(releaseName(older))}</a>`
    : '<span>No older releases</span>';
  const forward = newer
    ? `<a href="${pageUrl(newer)}" rel="next">Newer: ${escapeHtml(releaseName(newer))} <span aria-hidden="true">→</span></a>`
    : '<span>This is the latest release</span>';
  return `        <nav class="release-pager" aria-label="Browse releases">
          ${back}
          ${forward}
        </nav>`;
}

/**
 * One version's notes with its date, and the way to the versions around it.
 * @param {Release} release
 * @param {Release | undefined} older
 * @param {Release | undefined} newer
 */
function renderSelected(release, older, newer) {
  const sections = release.sections
    .map(
      (section) =>
        `        <h3>${escapeHtml(section.title)}</h3>\n        <ul>\n${section.items
          .map((item) => `          <li>${escapeHtml(item)}</li>`)
          .join('\n')}\n        </ul>`,
    )
    .join('\n');
  const as = release.publishedAs ? ` · released as ${escapeHtml(release.publishedAs)}` : '';
  return `      <article class="release" aria-labelledby="release-title">
        <p class="fine"><time datetime="${release.date}">${formatDate(release.date)}</time>${as}</p>
        <h2 id="release-title">${escapeHtml(releaseName(release))}</h2>
        <p>${escapeHtml(release.summary)}</p>
${sections}
        <p><a href="https://github.com/${REPO}/releases/tag/v${release.version}">Release page and downloads on GitHub</a></p>
${renderPager(older, newer)}
      </article>`;
}

/**
 * The release history for one page: every version listed, the selected version's notes, and Older /
 * Newer.
 * @param {Release[]} releases newest first
 * @param {number} [selected] index into `releases`
 */
export function renderHistory(releases, selected = 0) {
  const release = releases[selected];
  if (!release) return '    <p>No release has been published yet.</p>';
  return `    <div class="release-layout">
${renderIndex(releases, selected)}
${renderSelected(release, releases[selected + 1], releases[selected - 1])}
    </div>`;
}

/**
 * Every page of the release history: the index (the latest release; also at releases/ so a shortened
 * address still works) and one page per version.
 * @param {Release[]} releases newest first
 * @returns {ReleasePage[]}
 */
export function releasePages(releases) {
  const index = {
    selected: 0,
    title: 'Release history · TTSNative',
    description:
      "What's new in each version of TTSNative, the free, private text-to-speech reader.",
    canonical: '%BASE_URL%/releases.html',
  };
  return [
    { file: 'releases.html', ...index },
    { file: 'releases/index.html', ...index },
    ...releases.map((release, selected) => ({
      file: `${releasePath(release.version)}index.html`,
      selected,
      title: `${releaseName(release)} · Release history · TTSNative`,
      description: `What changed in ${releaseName(release)}, released ${formatDate(release.date)}.`,
      canonical: pageUrl(release),
    })),
  ];
}

/**
 * The release history shell (site/releases.html) filled in for one page.
 * @param {string} template
 * @param {Release[]} releases newest first
 * @param {ReleasePage} page
 */
export function fillReleasePage(template, releases, page) {
  return template
    .replaceAll('%PAGE_TITLE%', () => escapeHtml(page.title))
    .replaceAll('%PAGE_DESCRIPTION%', () => escapeHtml(page.description))
    .replaceAll('%PAGE_URL%', () => page.canonical)
    .replace(HISTORY_MARKER, () => renderHistory(releases, page.selected));
}

/**
 * @param {GitHubRelease} release
 * @returns {Installer | null}
 */
function publishedInstaller(release) {
  const version = release.tag_name.slice(1);
  const name = installerName(version);
  const download = `https://github.com/${REPO}/releases/download/${release.tag_name}/`;
  /** @param {string} file */
  const asset = (file) =>
    release.assets.find(
      (item) => item.name === file && item.browser_download_url === download + file,
    );
  const exe = asset(name);
  if (!exe || !directSourceDigest(release, version)) return null;
  return {
    version,
    url: exe.browser_download_url,
    size: exe.size,
    date: release.published_at.slice(0, 10),
    checksums: asset('SHA256SUMS.txt')?.browser_download_url ?? null,
    signature: asset(`${name}.sig`)?.browser_download_url ?? null,
  };
}

/**
 * Follow GitHub's pagination without sending credentials to a URL from the Link header.
 * @param {Response} response
 * @param {number} page
 */
function nextReleasePage(response, page) {
  const link = /<([^<>]+)>\s*;\s*rel="next"/.exec(response.headers.get('link') ?? '')?.[1];
  if (!link) return null;
  const url = new URL(link);
  const value = url.searchParams.get('page') ?? '';
  const next = Number(value);
  if (
    url.origin !== new URL(RELEASE_API).origin ||
    !/^\d+$/.test(value) ||
    !Number.isSafeInteger(next) ||
    next <= page
  )
    throw new Error('GitHub releases: invalid next page');
  return next;
}

/** @param {typeof fetch} request */
async function publishedReleases(request) {
  const headers = {
    accept: 'application/vnd.github+json',
    ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
  };
  /** @type {Map<string, GitHubRelease>} */
  const releases = new Map();
  for (let page = /** @type {number | null} */ (1); page !== null;) {
    const response = await request(`${RELEASE_API}?per_page=100&page=${page}`, { headers });
    if (!response.ok) throw new Error(`GitHub releases: HTTP ${response.status}`);
    for (const release of /** @type {GitHubRelease[]} */ (await response.json())) {
      const version = release.tag_name.slice(1);
      if (
        !release.draft &&
        !release.prerelease &&
        release.tag_name === `v${version.trim()}` &&
        isStable(version) &&
        !releases.has(version)
      ) {
        releases.set(version, release);
      }
    }
    page = nextReleasePage(response, page);
  }
  return releases;
}

/**
 * Published versions and the recent stable Windows installers with GitHub SHA-256 digests and
 * reachable links. Builds read metadata and send HEAD requests. Release certification independently
 * verifies the actual installer checksum and updater signature.
 * @param {typeof fetch} [request]
 * @returns {Promise<{ published: Set<string>, installer: Installer | null, installers: Installer[] }>}
 */
export async function githubReleases(request = fetch) {
  const published = [...(await publishedReleases(request))].sort(([first], [second]) =>
    compareVersions(second, first),
  );
  /** @type {Installer[]} */
  const installers = [];
  let installer = null;
  const latest = published[0]?.[0];
  for (const [version, release] of published) {
    const candidate = publishedInstaller(release);
    if (!candidate) continue;
    const check = await request(candidate.url, { method: 'HEAD', redirect: 'follow' });
    if (!check.ok) {
      if (check.status === 404 || check.status === 410) continue;
      throw new Error(
        `${installerName(candidate.version)} is listed but its download answers HTTP ${check.status}`,
      );
    }
    if (version === latest) installer = candidate;
    installers.push(candidate);
    if (installers.length === RECENT_INSTALLERS) break;
  }
  return {
    published: new Set(published.map(([version]) => version)),
    installer,
    installers,
  };
}
