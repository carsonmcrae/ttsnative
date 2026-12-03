# Website discoverability and search measurement

## Public baseline

The November 30, 2026 audit found **2.3.0** as the current public release. The website linked to its
direct Windows installer, GitHub published the matching EXE and MSIX, and the US Store listing
returned TTSNative as a free Windows app. The direct installer remains available alongside the
Store. The native downloads are for 64-bit Windows 11. macOS and Linux use source setup.
[Website](https://ttsnative.com/) · [GitHub 2.3.0 release](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.3.0) · [Microsoft Store](https://apps.microsoft.com/detail/9PP3BKBDJP9R?hl=en-US&gl=US)

The public homepage returned HTTP 200 with a self-canonical URL. HTTP redirected to HTTPS and
a nonexistent route returned 404. The sitemap listed nine URLs, including the download handoff.
The release-index alias at `/releases/` served the same article as `/releases.html` with the latter
as its canonical. The homepage used static HTML and had descriptive screenshot text. It lacked
application structured data, dedicated task guides, and crawlable transcripts for its demos.
The live robots file allowed all crawlers under a wildcard rule and linked the sitemap.

Google returned an unusual-traffic challenge for the brand and site queries during the audit.
Bing returned search results, with zero matching domain destinations across four brand, domain,
and URL queries after expanding its result redirects. A separate public web search surfaced the
homepage and several internal pages. Engine-specific indexing remains unverified. Record Google and Bing URL Inspection results separately
once the owner grants access. This change includes a production-mode website preview and an
indexability check. Deployment, crawler recrawl, engine indexing, and referral measurement happen
on separate schedules. [Google Search Console URL Inspection](https://support.google.com/webmasters/answer/9012289) · [Bing URL Inspection](https://www.bing.com/webmasters/help/url-inspection-55a30305)

## Pages and search intent

The homepage reader answers the broad text-to-speech query with a task visitors can complete
immediately. The reader accepts pasted text and defaults to an on-device voice when one is
available. Online voices appear in the same picker and require confirmation before the browser sends
the passage to its speech provider. GitHub Pages serves static files, and TTSNative operates no
website speech endpoint or database. The Windows app provides Kokoro voices, document import, and
audio export.

The homepage accepts passages of 3 to 10,000 characters, queues one speech chunk at a time, and allows
six starts per minute in an open page. These are browser-side controls. They do not limit requests to
static assets on GitHub Pages, and the site has no speech endpoint to protect. The reader's content
security policy blocks page-script network connections and form submission, and browser speech uses the selected provider separately.

The top navigation links to the standalone Features, Guides, Blog, Install and About pages. Keep the
existing homepage fragments as links to their new destinations, and leave `/download/` available as
the stable installer handoff.

The blog adds first-party guidance for tasks that need more context than the homepage. Link posts
to the reader and the relevant guides. After deployment, inspect the blog index and first post in
both webmaster dashboards and track impressions for `text to speech`, `free text to speech online`
and `offline text to speech Windows`. Treat sponsored placements and organic results separately.
[Google Search Essentials](https://developers.google.com/search/docs/essentials) · [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

The preview adds seven task guides and a guide directory. These are the canonical paths after
deployment. Each guide explains the workflow, relevant limitations, where to get help, and how
to install TTSNative. Use the strongest matching guide when linking from Help, a release note,
the README, or an answer to a user.

| Priority | User question                                                                         | Public page                              |
| -------- | ------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1        | Where can I get free, private Windows TTS that generates audio offline?               | `/guides/offline-text-to-speech/`        |
| 2        | How do I make an MP3, WAV, chaptered M4B, or read-along EPUB from my books or drafts? | `/guides/convert-epub-pdf-to-audiobook/` |
| 3        | How can I give fictional characters different voices and review who said each line?   | `/guides/character-voices/`              |
| 4        | How can I read a scanned PDF aloud and check OCR text or follow the highlight?        | `/guides/pdf-accessibility/`             |
| 5        | Can I compare installed voices or make a voice from my own recording locally?         | `/guides/voice-studio/`                  |
| 6        | How do I correct a name that the voice mispronounces?                                 | `/guides/pronunciation/`                 |
| 7        | Can a local assistant read or export a document using TTSNative?                      | `/guides/local-tts-automation/`          |

The character-voice guide links the original fiction-author feedback and explains that ambiguous
passages need review. The production build only advertises Cast Review, the new pronunciation
workflow, and the expanded MCP catalog once their minimum published version is present. The local
automation guide distinguishes the released agent skill and its protocol from the newer general
automation catalog. Supplemental steps come from the same versioned Help articles the app ships.
The generator imports the articles as static text and never reads a local library or search index.
[App Help content](../../apps/web/src/features/help/article-content.json) · [Public guide content](../../scripts/site/guide-content.json) · [Issue #116](https://github.com/carsonmcrae/ttsnative/issues/116)

Comparisons use specific documented workflows. ElevenLabs describes an online audiobook production
workspace. NaturalReader documents MP3 conversion in its Personal offering. Speechify documents
on-device generation on iOS. The TTSNative guides explain device support, internet and model
requirements, available output formats, and when each workflow is useful.
[ElevenLabs Audiobooks](https://elevenlabs.io/docs/eleven-creative/products/audiobooks) · [NaturalReader Personal audio guide](https://help.naturalreaders.com/en/articles/11543218-working-with-text-and-audio-personal-version) · [Speechify on-device voices](https://speechify.com/news/speechify-launches-on-device-ios-ai-voices-for-offline-reading/)

## Crawling and structured data

The candidate sitemap includes the blog and its first post as indexable canonical pages. It excludes the download handoff,
the duplicate release-index alias, and the 404 page. Guide and release content is readable in the
HTML before JavaScript runs. The site build checks internal links and fragments, sitemap parity,
unique titles and descriptions, self-canonicals, accidental noindex, types and key fields of the
JSON-LD, and published-version gating. The homepage identifies TTSNative as a free
`SoftwareApplication` with a first-party maintainer, MIT application licence, official project
and Store links, published Windows version, and verified download. The voice guides explain model
requirements and separate licences. Articles use `TechArticle`. The guide directory uses
`CollectionPage`. The homepage includes two `VideoObject` entries drawn from the supplied videos
and links to their captions. The site adds readable transcripts and uses descriptive image alt
text. No rating or review is asserted in the markup. Google requires eligible reviews or ratings
for the software app rich result. [Google software app structured data](https://developers.google.com/search/docs/appearance/structured-data/software-app)

| Service                                        | Search access and limits                                                                                                                                                                                                                                                                  |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Search and its AI Overviews and AI Mode | Googlebot can read the public pages. Google documents the same core search requirements for these features and no special AI markup. The proposed Google-Extended rule blocks its covered training and certain Gemini grounding uses. This is separate from AI features in Google Search. |
| Bing and AI experiences drawing on Bing        | Bingbot can read indexable pages. Use Webmaster Tools to inspect URLs and see their actual status. IndexNow sends changed addresses to participating engines after rollout.                                                                                                               |
| ChatGPT Search                                 | OAI-SearchBot can read the public guides. GPTBot has its own disallow rule. OpenAI also documents `utm_source=chatgpt.com` on applicable outbound referrals.                                                                                                                              |
| Perplexity                                     | PerplexityBot can read the public guides. Its crawler documentation treats user-directed requests separately and describes search indexing separately from foundation model training.                                                                                                     |

The draft robots policy controls Google-Extended and GPTBot through their documented names.
Each search engine decides what to index, rank, or cite. Versioned pages, explicit limitations,
original evidence, and sites that link to those pages give search systems better sources to work
with. [Google AI features](https://developers.google.com/search/docs/appearance/ai-features) · [Google-Extended](https://developers.google.com/crawling/docs/google-extended) · [Bing webmaster guidelines](https://www.bing.com/webmasters/help/bing-webmaster-guidelines-30fba23a) · [OpenAI crawlers](https://developers.openai.com/api/docs/bots) · [OpenAI publisher FAQ](https://help.openai.com/en/articles/12627856-publishers-and-developers-faq) · [Perplexity crawler documentation](https://docs.perplexity.ai/docs/resources/perplexity-crawlers)

## Mobile and delivery baseline

Single Chromium samples used a 1440×900 desktop viewport and 412px Pixel 7 emulation. The public
site and local preview both returned 200, loaded ten resources without errors, and had no horizontal
overflow. All five homepage images have descriptive alt text and intrinsic dimensions, and four are
lazy-loaded. The two videos use captions and defer preloading.

| Homepage sample | Live LCP | Local preview LCP | Live CLS | Local preview CLS |
| --------------- | -------: | ----------------: | -------: | ----------------: |
| Desktop         | 1,344 ms |            284 ms |    0.010 |             0.002 |
| Emulated mobile |   320 ms |            260 ms |        0 |                 0 |

The preview was served from loopback without compression. The live site was served from the public
CDN with gzip. These unthrottled samples describe delivery and viewport behavior at the time of the
audit. Compare post-deployment performance on the same origin and network conditions.

## Browser-local Kokoro evaluation

A localhost prototype used Kokoro.js 1.2.1, Transformers.js 3.8.1 and the Apache-2.0
Kokoro 82M v1.0 q8 ONNX model at revision `1939ad2a8e416c0acfeecc08a694d14ef25f2231`.
It generated Heart and Bella audio from typed English text inside a dedicated Edge worker. The
model's SHA-256 matched the upstream LFS object. The worker fetched model, voice and runtime assets
from localhost and rejected other origins. The passage stayed in worker messages and audio stayed
in memory. The production reader and Pages workflow do not load any part of this prototype.
[Model assets](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231)
· [Kokoro.js runtime](https://github.com/hexgrad/kokoro/blob/main/kokoro.js/README.md)

| Metric                                                    | Edge q8 WASM | Edge q8 WebGPU |
| --------------------------------------------------------- | -----------: | -------------: |
| Worker setup with a loopback download                     |       1.53 s |         1.81 s |
| First Heart synthesis                                     |      14.01 s |        16.38 s |
| Warm Heart synthesis                                      |      12.96 s |        12.92 s |
| Bella synthesis with the network disconnected after setup |      18.69 s |        14.03 s |
| Renderer working set immediately after setup              |       628 MB |         629 MB |

The passage produced roughly 13 seconds of speech. Measurements are single-run desktop observations
on a Ryzen 9 5950X with 64 GB of RAM and a GeForce RTX 3080. Working set is the sum for Edge renderer processes,
including a roughly 84 MB idle baseline. It excludes GPU-process memory and is a snapshot rather
than a peak. Loopback time excludes consumer-network latency. WASM was single-threaded. The WebGPU adapter
reported NVIDIA Ampere. The q8 WebGPU run assigned some operations to the CPU, so the result does not predict the performance of
different WebGPU model formats or hardware. Phone performance and listening quality remain unverified.

With immutable HTTP caching alone, the 92.36 MB model and 21.60 MB WASM file downloaded again
after navigation, and a disconnected reopen failed. With a separate versioned Cache Storage
experiment on the same browser context, model setup after navigation took 1.28 s and a disconnected
reopen took 1.32 s, with zero additional requests in either case. This does not establish
persistence across browser restarts, eviction, or private browsing.

The 92.36 MB weights, 21.60 MB WASM runtime, 2.21 MB worker, loader and tokenizer files, and two
0.52 MB voices totaled 117.26 MB before HTTP compression. At that size, roughly 850 uncached setups
would consume the entire documented 100 GB monthly GitHub Pages soft bandwidth allowance, before
other website traffic. Local gzip reduced the main assets to about 68 MB before voice vectors and
other small files. That compression was measured on disk and depends on the host serving it. The upstream WebGPU-recommended fp32 model alone is 325.53 MB.
[GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

Keep the prototype out of the public build until there is a distribution path with a reviewed
browser-only dependency set, corresponding source and notices for the embedded eSpeak NG, and an
asset host that can sustain cold downloads. The stock npm dependency graph pulls in a Node-only
image dependency with high-severity advisories. That finding concerns the build dependency graph,
rather than the browser's text path. eSpeak NG's licence remains relevant even though the npm
wrapper lists Apache-2.0. [eSpeak NG source and licence](https://github.com/espeak-ng/espeak-ng)

A browser release candidate would use pinned same-origin worker code and a versioned asset manifest
with expected lengths and SHA-256 hashes. If the model bytes use a separate approved origin, limit
worker requests to that origin and its specific asset locations, verify bytes before caching, and
test CORS on the final responses. Use a user-triggered download with progress and retry, keep only
versioned model assets in cache, preserve browser-voice fallback, and revoke audio URLs or stop
the worker when a request becomes obsolete. Validate a fresh offline reopen and benchmark a
physical phone before promising either. These checks do not require sending writing to a server.

## Owner setup and measurement

1. Verify `https://ttsnative.com/` in Google Search Console and Bing Webmaster Tools. Use an
   existing property or an owner-approved verification method. Bing can import verified Search
   Console properties. Grant read access if someone else will collect the baseline.
2. In each property, inspect the homepage, current release page, and any guide address. Capture
   index status, selected canonical, crawl date, and reported exclusion reason. Save the prior 28
   days of page and query totals. Submit `https://ttsnative.com/sitemap.xml` from each dashboard
   after the approved deployment and confirm successful processing.
3. Save the generated site from before and after each approved deployment. Run the changed-page
   check below with those folders. If the owner authorizes IndexNow and publishes its ownership
   file at the canonical origin, set the approved key in `TTSNATIVE_INDEXNOW_KEY` and add
   `--submit`. The script requires the public HTML to match the new snapshot, or a permanent
   redirect or removal for retired URLs. The initial dry run is local and prints URLs only.
4. Compare the first full 28 days after publication with the preceding 28 days. Record indexed
   canonicals, exclusions, pages with impressions, organic clicks, and landing pages. Group queries
   containing TTSNative or TTS Native separately from queries by workflow. Leave hidden or
   anonymized queries in the overall totals. Spot-check the priority questions by engine and note
   whether a product citation leads to the guide that answers the question.
5. Use first-party aggregated referrer or campaign data for identifiable AI-search links if the
   host makes it available. Record unavailable reporting as unknown. Keep only aggregate counts
   and public routes. The site and app add no tracking, fingerprinting, or telemetry for this work.
   Use Google's Generative AI report for clicks and impressions within Search. Those figures also
   appear in overall Search performance. Use Bing's AI Performance report for citations and grounding
   queries, with web clicks tracked separately.

Track the homepage for broad queries such as “text to speech,” “TTS,” and “free text to speech.”
Track the guide URLs for “offline text to speech Windows,” “read PDF aloud,” and “convert EPUB to
audiobook.” Record the exact dates covered by each report and compare the same search type and
date ranges. GitHub's traffic report counts visits and clones for the repository. Keep those
separate from traffic arriving at `ttsnative.com`.

Group landing pages by the destination a searcher actually reached:

| Destination                              | Measure without adding a tracker                                                                                                                                                         |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Homepage and browser reader              | Search clicks to the canonical homepage measure arrival. A homepage click does not show whether someone pressed Speak.                                                                   |
| Install instructions and workflow guides | Search clicks to each canonical URL measure arrival. Keep direct search visits separate from internal clicks.                                                                            |
| Official downloads and GitHub            | Compare aggregate GitHub website referrals and published release asset counts over the same window, where available. An asset download does not show whether somebody installed the app. |

Save separate exports for finalized and provisional search windows. Report visible branded and
nonbranded query clicks alongside an unattributed remainder. Treat browser playback, internal
navigation, and successful installation as unmeasured unless first-party aggregate evidence is
available. A later measurement decision can consider anonymous aggregate counts without text,
device identifiers, cross-site scripts, or cookies. The current site adds no instrumentation.

[Google Search AI reporting](https://developers.google.com/search/blog/2026/12/search-generative-ai-insights) · [Bing AI Performance](https://www.bing.com/webmasters/help/ai-performance-9f8e7d6c)

### December 3, 2026 discovery baseline

Keep the finalized search window separate from newer provisional data. The source for the counts is
the recorded owner-dashboard review, except where the table identifies a public check.

| Measure                              | Verified baseline and coverage                                                                                                                                                                                                                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google web search, Nov 30–Dec 1      | 22 clicks and 67 impressions. Visible branded queries account for 18 clicks, and the remaining four are unclassified. The homepage received 21 of the 22 clicks.                                                                                                                                                 |
| Priority URL inspections             | Google reported the homepage and offline guide indexed. Google had discovered the PDF and audiobook guides. Bing reported the homepage indexed and all three guides discovered and awaiting crawl. Both dashboards processed the Dec 1 sitemap with 17 discovered URLs. The Dec 3 public sitemap served 23 URLs. |
| AI search                            | Google's Generative AI report showed 3 clicks and 39 impressions within the same Google Search totals. Bing reported zero citations through Dec 1. ChatGPT and Perplexity citations or referrals have no verified counts.                                                                                        |
| GitHub traffic and release downloads | GitHub's 14-day traffic report on Dec 3 showed 60 repository views (32 unique) referred from ttsnative.com and 11 views (10 unique) from Bing. The public v2.5.0 release API counted 10 direct Windows EXE downloads on Dec 3. Store downloads and successful installs are unmeasured here.                      |
| External references                  | AlternativeTo approved the TTSNative listing. It includes Balabolka as an alternative and showed no reviews at the Dec 3 check. Tingkaopu lists the Windows app and Agensi lists the Reader skill. Attributable traffic from these listings is unverified.                                                       |

[Google Search Console](https://search.google.com/search-console/performance/search-analytics?resource_id=sc-domain%3Attsnative.com) · [Bing Webmaster Tools](https://www.bing.com/webmasters/) · [GitHub release asset counts](https://api.github.com/repos/carsonmcrae/ttsnative/releases/tags/v2.5.0) · [GitHub Traffic](https://github.com/carsonmcrae/ttsnative/graphs/traffic)

[AlternativeTo listing](https://alternativeto.net/software/ttsnative/about/) · [Tingkaopu listing](https://tingkaopu.com/en/tool/ttsnative/) · [Agensi Reader skill](https://www.agensi.io/skills/ttsnative-reader-private-document-narration-and-audiobooks)

For the next 28-day comparison, capture a dated baseline for each source on the day the website goes
live. Count only visible, classified queries when reporting nonbranded impressions and clicks.
Classify them by the workflow the visitor searched for, including offline Windows reading, PDF
narration and EPUB-to-audiobook export. Record each guide's index status and entrance clicks. Record
the change in the exact EXE asset count and, if available, website referrals into GitHub over their
own reporting window. Keep unmatched queries, browser play, internal link clicks and completed
installs unmeasured. Compare guide indexing and nonbranded impressions before interpreting click
changes. The baseline is too short and branded to estimate a conversion rate.

```powershell
$publishedVersion = '2.5.0' # Use the version of the published installer you want to verify.
node scripts/site/build-site.mjs --out .tools/site-candidate --base-url https://ttsnative.com --releases github --expect-installer $publishedVersion
node scripts/site/indexnow.mjs .tools/site-before .tools/site-candidate
```

`$publishedVersion` is the expected public installer version, independent of the checkout version.
Keep the previous generated site directory as `.tools/site-before`. Build locally before the live
URL checks. The website build fails when the requested release and validated installer disagree.
IndexNow and webmaster sitemap submissions are optional owner-operated steps after approval.
[Google sitemap instructions](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) · [Bing performance reports](https://www.bing.com/webmasters/help/search-performance-c680da36) · [IndexNow protocol](https://www.indexnow.org/documentation)

## Change review

For a significant feature, compare the README, wiki, relevant website guides, in-app Help,
Microsoft Store description, and release notes for accuracy. Reuse an existing public guide where
the workflow fits. Give new guidance its minimum released version when the feature is still on a
development branch. Use screenshots of sample material. Run the site checks and Windows download
preflight, and then repeat the indexability checks against the deployed pages after authorization.
[Cross-surface review](../../AGENTS.md) · [Release process](release-process.md)
