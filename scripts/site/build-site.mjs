// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Assemble the TTSNative website for GitHub Pages (and for local preview and tests).
 * Scope: Copies site/, the videos and posters from docs/media and the screenshots from docs/images;
 *   drops sections whose files are missing (`<!-- requires: … -->` … `<!-- /requires -->`); fills in
 *   %BASE_URL% (the address Pages reports, so a custom domain is picked up automatically); adds the
 *   Windows download, the latest version and the release history, one page per version plus the index
 *   (releases.mjs; with `--releases github` only published releases and verified installers,
 *   otherwise the Windows link leads to the public download page) and the live Store listing;
 *   builds the public guides and verifies canonical pages before writing sitemap.xml and robots.txt.  Usage: `node scripts/site/build-site.mjs --out _site --base-url https://example.com [--releases github]
 *   [--expect-installer X.Y.Z]` (the last fails the build unless that version's installer is advertised).
 * Does NOT belong: The page content (site/) or deployment (.github/workflows/pages.yml).
 */
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../lib/paths.mjs';
import { readReleases } from '../lib/releases.mjs';
import {
  applyConditions,
  fillDownload,
  fillHead,
  fillLatest,
  fillOlderInstallers,
  fillReleasePage,
  githubReleases,
  releasePages,
  releasedFlags,
  dropUnreleased,
  keepUnreleased,
} from './releases.mjs';
import { fillStore, storeListing } from './store.mjs';
import { fillHomeDiscovery, fillPageDiscovery, robotsText } from './discovery.mjs';
import {
  brokenLinks,
  checkPublicAssets,
  checkReleaseFlags,
  pageProblems,
  referencedMedia,
  sitemap,
} from './checks.mjs';
import { renderPublicGuides } from './guides.mjs';
import { fillPublicVideos } from './videos.mjs';

/** @param {string} name */
function option(name) {
  const index = process.argv.indexOf(name);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  if (!value) throw new Error(`missing ${name}`);
  return value;
}

/** Keeps a `requires` block only when every file it names exists in the output. */
export function applyRequirements(/** @type {string} */ html, /** @type {string} */ out) {
  return html.replace(
    /<!-- requires: ([^>]*?) -->([\s\S]*?)<!-- \/requires -->\n?/g,
    (_, files, body) =>
      String(files)
        .split(/\s+/)
        .every((file) => existsSync(path.join(out, file)))
        ? body
        : '',
  );
}

/**
 * After a release, the Pages run is told which installer it must find (`--expect-installer`), so a
 * site that would not advertise the new version and its verification files fails visibly.
 * @param {import('./releases.mjs').Installer | null} installer
 */
async function installerAsExpected(installer) {
  if (!process.argv.includes('--expect-installer')) return true;
  const expected = option('--expect-installer');
  if (installer?.version !== expected) {
    console.error(
      `expected the Windows installer ${expected} to be published; found ${installer ? installer.version : 'none'}`,
    );
    return false;
  }
  const { checksums, signature } = installer;
  if (!checksums || !signature) {
    console.error(`expected version-pinned checksums and an updater signature for ${expected}`);
    return false;
  }
  const responses = await Promise.all(
    [checksums, signature].map((url) => fetch(url, { method: 'HEAD', redirect: 'follow' })),
  );
  if (responses.every((response) => response.ok)) return true;
  console.error(`could not reach the published checksums or updater signature for ${expected}`);
  return false;
}

/** Release notes and installer links for the selected build mode. */
async function releaseInfo() {
  const finished = readReleases().releases.filter((release) => !release.draft);
  const known = finished.map((release) => release.version);
  const mode = process.argv.includes('--releases') ? option('--releases') : 'local';
  if (mode === 'local') {
    return { releases: finished, installer: null, olderInstallers: [], known, github: false };
  }
  if (mode !== 'github') throw new Error('Unknown --releases mode: ' + mode);
  const { published, installer, installers } = await githubReleases();
  return {
    releases: finished.filter((release) => published.has(release.version)),
    installer,
    olderInstallers: installer ? installers.slice(1) : installers,
    known,
    github: true,
  };
}

/**
 * Only copy website media and the screenshots that the home page and public guides reference.
 * @param {string} out
 * @param {{ html: string }[]} guides
 */
function copyMedia(out, guides) {
  const media = path.join(repoRoot, 'docs', 'media');
  mkdirSync(path.join(out, 'media'), { recursive: true });
  const templates = path.join(repoRoot, 'site');
  const sources = [
    ...readdirSync(templates, { encoding: 'utf8', recursive: true })
      .filter((file) => file.endsWith('.html'))
      .map((file) => readFileSync(path.join(templates, file), 'utf8')),
    ...guides.map((guide) => guide.html),
  ];
  const publishedMedia = referencedMedia(sources, 'media', 'mp4|webm|webp|vtt|png|jpe?g|svg|mp3');
  for (const file of readdirSync(media)) {
    if (publishedMedia.has(file))
      copyFileSync(path.join(media, file), path.join(out, 'media', file));
  }
  const wanted = referencedMedia(sources, 'images', 'webp|png|jpe?g|svg');
  const tutorials = referencedMedia(sources, 'tutorials', 'mp4|webp|vtt');
  if (tutorials.size) mkdirSync(path.join(out, 'tutorials'), { recursive: true });
  for (const file of tutorials) {
    copyFileSync(
      path.join(repoRoot, 'apps', 'web', 'public', 'tutorials', file),
      path.join(out, 'tutorials', file),
    );
  }
  mkdirSync(path.join(out, 'images'), { recursive: true });
  for (const file of wanted) {
    copyFileSync(path.join(repoRoot, 'docs', 'images', file), path.join(out, 'images', file));
  }
}

/** @param {string} out @param {string} base @param {(html: string, page: string) => string} fill @param {boolean} writersPublished */
function renderSections(out, base, fill, writersPublished) {
  /** @param {string} name */
  const partial = (name) =>
    readFileSync(
      path.join(repoRoot, 'site', 'partials', 'blog-' + name + '.html'),
      'utf8',
    ).trimEnd();
  const blogBack = partial('back');
  const blogCredit = partial('credit');
  const dialogue = partial('dialogue');
  const sections = [
    {
      page: 'features/index.html',
      title: 'TTSNative features',
      description:
        'Read documents aloud, follow along with highlighting, and save narration as audio.',
    },
    {
      page: 'install/index.html',
      title: 'Install TTSNative',
      description: 'Get the Windows app or run TTSNative from source on Windows, macOS, or Linux.',
    },
    {
      page: 'about/index.html',
      title: 'About TTSNative',
      description: 'Learn how TTSNative handles privacy, how it is built, and where to get help.',
    },
    {
      page: 'blog/index.html',
      title: 'TTSNative Blog',
      description:
        'Practical text-to-speech tips for writers and readers. Proofread drafts aloud, read documents offline, and make audiobooks.',
      kind: /** @type {const} */ ('collection'),
    },
    {
      page: 'blog/listen-to-documents-offline/index.html',
      title: 'Why I built TTSNative to read documents aloud',
      description:
        'Why Carson McRae built a free offline text-to-speech app for PDFs, EPUBs and drafts.',
      kind: /** @type {const} */ ('blog'),
    },
    {
      page: 'blog/proofread-dialogue-aloud/index.html',
      title: 'Do your characters sound too alike? Read the scene aloud',
      description:
        'Hear whether two characters speak in the same rhythm. Try a short before-and-after scene and use text-to-speech to spot dialogue worth revising.',
      kind: /** @type {const} */ ('blog'),
    },
  ];
  sections.push({
    page: 'blog/read-your-writing-aloud/index.html',
    title: 'Read your draft aloud to check tone and flow',
    description:
      'Hear how a message sounds before you send it. Use free text-to-speech to check tone, catch repeated words, and proofread longer drafts.',
    kind: 'blog',
  });
  const writersPost = 'blog/tts-for-writers/index.html';
  if (writersPublished) {
    sections.push({
      page: writersPost,
      title: 'How I use TTSNative to write, revise and hear a draft',
      description:
        'Draft chapters, proofread aloud, cast dialogue and export a manuscript or audiobook.',
      kind: 'blog',
    });
  } else {
    rmSync(path.join(out, writersPost));
    rmSync(path.join(out, 'blog/tts-for-writers/writing-desk.png'));
    rmSync(path.join(out, 'blog/tts-for-writers/cover.webp'));
  }
  return sections.map((post) => {
    const template = readFileSync(path.join(out, post.page), 'utf8')
      .replaceAll('<!-- blog:back -->', () => blogBack)
      .replaceAll('<!-- blog:credit -->', () => blogCredit)
      .replaceAll('<!-- blog:dialogue -->', () => dialogue);
    const html = fill(template, post.page);
    const discovered = fillPageDiscovery(html, base, post);
    return {
      page: post.page,
      html:
        post.page === 'features/index.html' ? fillPublicVideos(discovered, out, base) : discovered,
      indexing: /** @type {const} */ ('index'),
    };
  });
}
/** @param {import('./checks.mjs').SitePage[]} pages @param {string} base @param {string} navigation */
function addNavigation(pages, base, navigation) {
  for (const entry of pages) {
    if (entry.indexing !== 'index') continue;
    const route = base + '/' + entry.page.replace(/(^|\/)index\.html$/, '$1');
    const header = navigation
      .replaceAll('%BASE_URL%', () => base)
      .replaceAll(/(<a href=")([^"]+)(")/g, (link, start, href, end) =>
        href === route ? start + href + end + ' aria-current="page"' : link,
      );
    const skip =
      entry.html.includes('id="main"') && !entry.html.includes('class="skip"')
        ? '<a class="skip" href="#main" tabindex="0">Skip to content</a>\n    '
        : '';
    entry.html = entry.html.replace(/<main\b/, (main) => skip + header + '    ' + main);
    entry.html = entry.html.replace(/(<main\b[^>]*\bid="main")/, '$1 tabindex="-1"');
  }
}

/**
 * @param {string} out
 * @param {string} base
 * @param {(html: string, page: string) => string} fill
 * @param {Parameters<typeof fillHomeDiscovery>[2]} installer
 * @param {Parameters<typeof fillHomeDiscovery>[3]} listing
 * @returns {import('./checks.mjs').SitePage[]}
 */
function renderBasePages(out, base, fill, installer, listing) {
  return ['index.html', 'download/index.html', 'code-signing/index.html', '404.html'].map(
    (page) => {
      const filled = fill(readFileSync(path.join(out, page), 'utf8'), page);
      if (page === 'index.html') {
        return {
          page,
          html: fillHomeDiscovery(filled, base, installer, listing),
          indexing: 'index',
        };
      }
      if (page === 'code-signing/index.html') {
        const html = fillPageDiscovery(filled, base, {
          page,
          title: 'Code signing policy',
          description:
            "How TTSNative's Windows releases are signed, who may approve a signature, and what the app sends over the network.",
        });
        return { page, html, indexing: 'index' };
      }
      return { page, html: filled, indexing: 'excluded' };
    },
  );
}

/** @param {import('./checks.mjs').SitePage[]} pages @param {string} out @param {string} base */
function writeVerifiedPages(pages, out, base) {
  for (const { page, html } of pages) {
    mkdirSync(path.dirname(path.join(out, page)), { recursive: true });
    writeFileSync(path.join(out, page), html);
  }
  // Every page exists now, so the links and fragment IDs between them can be checked.
  const problems = pages.flatMap((entry) => [
    ...pageProblems(entry, base),
    ...brokenLinks(entry.html, out, base, entry.page).map(
      (ref) => entry.page + ': broken link ' + ref,
    ),
  ]);
  if (problems.length) {
    throw new Error('Site verification failed:\n  ' + problems.join('\n  '));
  }
}

async function main() {
  const out = path.resolve(option('--out'));
  let base = option('--base-url');
  while (base.endsWith('/')) base = base.slice(0, -1);
  // The base URL comes from the Pages configuration, and goes into HTML and XML unescaped.
  if (!/^https?:\/\/[\w.-]+(:\d+)?(\/[\w./-]*)?$/.test(base))
    throw new Error(`--base-url must be a plain http(s) origin, got "${base}"`);
  rmSync(out, { recursive: true, force: true });
  cpSync(path.join(repoRoot, 'site'), out, { recursive: true });
  // The shared head partial is inserted into the pages, never published on its own.
  rmSync(path.join(out, 'partials'), { recursive: true, force: true });

  const guides = renderPublicGuides();
  copyMedia(out, guides);

  const { releases, installer, olderInstallers, known, github } = await releaseInfo();
  if (!(await installerAsExpected(installer))) {
    process.exitCode = 1;
    return;
  }
  const latest = releases[0] ?? null;
  const released = releasedFlags(
    known,
    releases.map((release) => release.version),
  );
  // A version that has no notes yet (the next release, before release:prepare) gets no flag at all. The
  // published site drops such blocks (it never shows an unreleased card); a local build keeps them so
  // the layout can be checked.
  const undecided = github ? dropUnreleased : keepUnreleased;
  const shared = readFileSync(path.join(repoRoot, 'site', 'partials', 'head.html'), 'utf8');
  const navigation = readFileSync(
    path.join(repoRoot, 'site', 'partials', 'navigation.html'),
    'utf8',
  );
  const listing = storeListing(
    JSON.parse(
      readFileSync(path.join(repoRoot, 'apps', 'desktop', 'store', 'identity.json'), 'utf8'),
    ),
  );
  const fill = (/** @type {string} */ html, /** @type {string} */ page) => {
    checkReleaseFlags(html);
    const content = undecided(
      applyConditions(applyRequirements(fillHead(html, shared, page), out), released),
    );
    const download = fillOlderInstallers(
      fillDownload(content, installer, !github),
      olderInstallers,
    );
    return fillLatest(fillStore(download, listing), latest).replaceAll('%BASE_URL%', () => base);
  };
  const pages = renderBasePages(out, base, fill, installer, listing);
  const template = readFileSync(path.join(out, 'releases.html'), 'utf8');
  for (const release of releasePages(releases)) {
    const { file: page, title, description } = release;
    const html = fill(fillReleasePage(template, releases, release), page);
    if (page === 'releases/index.html')
      pages.push({ page, html, indexing: 'alias', canonical: base + '/releases.html' });
    else
      pages.push({
        page,
        html: fillPageDiscovery(html, base, { page, title, description }),
        indexing: 'index',
      });
  }
  for (const guide of guides) {
    const { page } = guide;
    if (!/^guides\/(?:[a-z0-9-]+\/)?index\.html$/.test(page))
      throw new Error('Invalid public guide path: ' + page);
    pages.push({
      page,
      html: fillPageDiscovery(fill(guide.html, page), base, guide),
      indexing: 'index',
    });
  }
  pages.push(...renderSections(out, base, fill, !github || Boolean(released['released-2.5.0'])));
  addNavigation(pages, base, navigation);
  writeVerifiedPages(pages, out, base);
  writeFileSync(path.join(out, 'sitemap.xml'), sitemap(pages, base));
  writeFileSync(path.join(out, 'robots.txt'), robotsText(base));
  const publicAssets = readdirSync(out, { encoding: 'utf8', recursive: true }).flatMap((file) => {
    const stat = statSync(path.join(out, file));
    return stat.isFile() ? [{ file, size: stat.size }] : [];
  });
  checkPublicAssets(publicAssets);
  const fallback = github ? 'no current Windows installer' : 'Windows links to public downloads';
  const offered = installer ? `Windows installer ${installer.version}` : fallback;
  console.log(
    `Site built in ${path.relative(repoRoot, out) || out} for ${base} (${releases.length} releases, ${offered})`,
  );
}

await main();
