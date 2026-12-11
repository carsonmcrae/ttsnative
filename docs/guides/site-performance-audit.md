# Website performance, accessibility and hosting audit

December 3, 2026. Production-mode local builds used seven published releases and the verified
2.5.0 download. The deployed GitHub Pages configuration is public, enforces HTTPS, and publishes
from a custom Actions workflow. The public homepage HEAD response advertised gzip and a ten-minute
cache lifetime. Measurements below came from loopback to avoid consuming public media bandwidth.

## Findings and fixes

| Priority | Evidence                                                                                                                                                                               | Change                                                                                                                                                            |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Medium   | On a 390 px viewport, the sticky header bottom was at 83 px and the walkthrough and install headings landed at 48 px. Focusing the skip link also partially covered mobile navigation. | Let the header scroll away on narrow screens, reserve scroll clearance on desktop, and give the skip link a focusable main landmark and its own row when focused. |
| Medium   | Mobile layout shift totals were 0.215 on Features, 0.167 on Install, and 0.255 on the blog. Font swaps, late controls, and the theme button moved visible content.                     | Avoid a late font swap, reserve the theme control's place, and render the blog controls in place before enabling them.                                            |
| Medium   | One reused screenshot cost 165,065 bytes on every cold Features and offline-guide visit. The artifact also published an unreferenced backup walkthrough.                               | Serve a pixel-identical 66,446-byte WebP for the screenshot and stage website media referenced by the public build.                                               |
| Low      | Replaying a 9,999-character passage recreated about 400 spans each time. An active recording could still report itself as playing during page exit.                                    | Reuse the read-along nodes for the same passage and pause recordings on page exit. Mark invalid text explicitly and retain the live validation message.           |

The browser reader still accepts 3–10,000 characters, queues one speech chunk at a time, and runs
one playback session at a time. The six-starts-per-minute gate could interrupt legitimate
auditions or retries. These existing limits and cancellation bound browser work, so the extra gate
was removed. Static media and other Pages requests bypass client JavaScript. Its playback limits
cannot control Pages traffic.

## Performance and transfer

Single cold and fresh-cache navigations per page and profile in Edge. Desktop used 20 Mbps down,
40 ms latency and unthrottled CPU. Mobile used 1.6 Mbps down, 150 ms latency, 4× CPU throttling,
and a 390 px viewport. Transfer uses Resource Timing, including response headers. Repeat visits
within the simulated max-age transferred zero bytes for these navigations. Browser cache eviction,
revalidation after expiry, and range requests for media can change this.

| Page                 | Cold KB before → after, both profiles | Desktop LCP ms before → after | Mobile LCP ms before → after | Mobile layout shift before → after |
| -------------------- | ------------------------------------: | ----------------------------: | ---------------------------: | ---------------------------------: |
| Home                 |                           63.9 → 63.8 |                     632 → 724 |                    632 → 848 |                          0.047 → 0 |
| Features             |                         368.4 → 269.8 |                     308 → 324 |                2,228 → 1,400 |                          0.215 → 0 |
| Install              |                           63.3 → 63.3 |                     216 → 244 |                    760 → 952 |                          0.167 → 0 |
| Guides index         |                           57.9 → 57.9 |                     192 → 188 |                    584 → 740 |                          0.014 → 0 |
| Offline guide        |                         224.2 → 125.7 |                     332 → 312 |                    572 → 796 |                          0.019 → 0 |
| Blog                 |                         276.9 → 277.0 |                     280 → 316 |                1,796 → 1,788 |                          0.255 → 0 |
| Proofreading article |                           78.6 → 78.7 |                     188 → 228 |                    628 → 660 |                          0.168 → 0 |

Initial network requests ranged from 6 to 12 per page. There were no observed off-origin requests,
MP3 requests, or MP4 requests on initial loads. Features fetched two posters and about 2 KB of
compressed captions. The home reader enabled Speak in about 0.23 s desktop and 1.17 s mobile in
the final performance pass. The font accounted for about 48.6 KB of the 63.8 KB cold home transfer.

CDP script time in the final pass was roughly 1–15 ms desktop and 5–86 ms mobile. Mobile long-task
blocking proxy ranged from zero to 198 ms, with the highest sample on the blog. A sampled picker
interaction had a 112 ms upper observed Event Timing duration. Media readiness also depends on the
asset download and decode. These lab snapshots are variable, do not produce field INP, and do
not establish Core Web Vitals at the 75th percentile. Several unchanged pages timed slower in
the final single run. [Core Web Vitals](https://web.dev/articles/vitals)

## GitHub Pages and monthly scenarios

The generated artifact fell from **21.52 MB to 21.14 MB**. The production-mode test now checks a
25 MB artifact budget and 12 MB per file, with the existing no-model check. Identical published
media files were not found when comparing hashes. The asset inventory in decimal units is:

- MP4s total **18.73 MB**. The 45-second overview is 7.61 MB, the full walkthrough is 9.17 MB, and five guide clips total 1.95 MB.
- Seven MP3s total **0.453 MB**. One clip is about 52–75 KB. An audition of Heart fetched about 67 KB with headers.
- PNG, WebP and SVG assets total **1.56 MB**, including screenshots, posters, covers, portraits, and icons.
- Raw CSS is **18.6 KB**, JavaScript about **14 KB**, and the single WOFF2 font **48.3 KB**.
- HTML, captions, sitemap, robots instructions and notices make up the remainder.

| Scenario, cold traffic                                                    | 1,000 visits | 10,000 visits | 50,000 visits |
| ------------------------------------------------------------------------- | -----------: | ------------: | ------------: |
| Homepage only, 64 KB per visit                                            |     0.064 GB |       0.64 GB |        3.2 GB |
| Homepage plus one Heart clip, 131 KB                                      |     0.131 GB |       1.31 GB |       6.55 GB |
| Homepage, Features and full walkthrough, 9.51 MB                          |      9.51 GB |       95.1 GB |      475.5 GB |
| Mix of 80% homepage only, 15% one sample, 4% overview, and 1% walkthrough |      0.48 GB |       4.83 GB |       24.2 GB |

Video estimates use full file size and treat Features as a second cold page. A partial watch or
a cached asset can use less, and repeated range requests or automated downloads can use more.
The mixed scenario is illustrative, not an observed completion rate. GitHub documents a 1 GB
published-site maximum, a 100 GB/month soft bandwidth limit and a 10-minute deployment timeout.
The 1 GB source-repository recommendation is separate. The 10-builds-per-hour limit does not
apply to the custom Actions publishing workflow. Repository traffic stats count repository
activity, not Pages data transfer. The audit did not obtain a monthly Pages byte counter.
[GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) · [Repository traffic API](https://docs.github.com/en/rest/metrics/traffic)

Pages is appropriate for ordinary visits and the modeled mix. Public MP4 URLs can be downloaded
directly by bots, hotlinked, or shared, and a video-heavy month can exceed the soft allowance.
Short optional media, on-demand playback and build budgets limit incidental bytes. GitHub
controls platform rate limits and may return HTTP 429. The repository has no per-visitor static
asset rate limiter, and scripted playback restrictions cannot protect file URLs.

## Accessibility, lifecycle and privacy checks

1. **Homepage, reader and recordings.** Keyboard focus and native media controls worked in Edge.
   NVDA's log recorded the skip link and the minimum-length message. The AX tree exposed the text
   field, voice picker and audio controls. The browser returned focus to invalid text, and without
   browser voices it disabled Speak and rendered the unavailable status.
2. **Features and install.** Walkthrough and download headings stay visible after anchor activation.
   The two main videos use caption tracks and keyboard-accessible transcripts. Existing captions
   describe on-screen action, and the guide tutorials have accompanying written steps. This was
   a presence and spot check rather than a full synchronized caption or audio-description review.
3. **Guides and blog.** One heading at level 1, named navigation and a main landmark were present.
   Blog links remained crawlable and filtering stayed keyboard accessible.

All seven pages were checked with axe using WCAG A/AA tags through 2.2, in light and dark at
320 CSS px. The baseline issue was obscured target size while the skip link was focused. The
post-change scans reported zero violations under those conditions. Checks included 320 and 640 CSS
px reflow, comparable to 400% and 200% zoom at 1280 px, and a separate doubled root text-size spot
check. Reduced-motion preferences were enabled for the accessibility run. NVDA was a targeted
announcement check rather than a complete screen-reader walkthrough. Section 508 E205.4 adopts
WCAG 2.0 A/AA, with 2.2 AA used here as the improvement target. These are scoped checks, without a
conformance or certification finding. [Revised Section 508](https://www.access-board.gov/508/) · [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

For the resource check, Edge used 64 simulated browser voices, a 9,999-character passage, real
MP3s, 12 repeated starts and handoffs, pauses, stops, and navigation away and back. After one
warm run, document and event-listener counts stayed stable. With node reuse, total renderer DOM
nodes increased by about 108 over the repeated run, compared with about 14,490 before the reuse
fix. Visible read-along nodes stayed at 400. Heap snapshots include browser media objects,
temporary allocations, and collectible nodes. The short run did not establish a leak or measure
peak long-session memory. Speech cancellation was observed at page exit. Recordings now pause at
page exit too, and returned pages were idle.

The homepage CSP permits same-origin scripts and media and blocks script network connections and
form submission. No page code logs, persists, or transmits the passage. A selected online voice
still requires confirmation before the browser can use its provider. The generated artifact
contained no browser model, inference runtime, source maps or development prototype. Focused
artifact inspection and a credential-pattern scan found no expected secret formats. Static media
keeps public URLs. GitHub Pages remains the sole site host and the publishing workflow is unchanged.

## Final follow-up

The production-mode build with verified Windows release 2.5.0 is now **17.63 MB**, down from
21.14 MB. MP4s account for **15.22 MB**, down from 18.73 MB. The seven MP3 files remain 453 KB
and the main videos and samples still load only after interaction.

| Video                |   Previous size |     Chosen size | Saved |
| -------------------- | --------------: | --------------: | ----: |
| Windows walkthrough  | 9,172,598 bytes | 6,833,036 bytes | 25.5% |
| Promotional overview | 7,610,443 bytes | 6,440,462 bytes | 15.4% |

FFmpeg compared several H.264 quality settings on the existing source files. The CRF 20
walkthrough trial was 7.51 MB, the CRF 23 trial was 5.95 MB, and the CRF 23 and 25 overview
trials were 6.78 and 5.61 MB. Some trials signaled H.264 Level 5.0. The selected encodes retain
each original H.264 High profile and level, 1920×1080, 30 fps, frame count and AAC bitstream.
The walkthrough uses a maximum four-second keyframe interval. The overview keeps its two-second
interval. The public URLs, posters, durations, and VideoObject metadata remain the same.

Side-by-side checks covered the reading pane, voice cards, export dialog, end card, motion graphics,
and fades. Sampled comparison scores were mean VMAF 96.06 / SSIM 0.99984 for the walkthrough and mean VMAF
95.56 / SSIM 0.99953 for the overview. The same AAC packet hashes confirm the speech and music
were copied without re-encoding. Desktop Edge, Edge at a 390 px viewport and desktop Firefox played
and sought both final files and exposed their caption tracks. Physical mobile playback was outside
this check. Full transfers of both primary videos now total **13.27 MB**, about 21% less.

### Caption coverage and keyboard walkthrough

The full audio tracks were cross-checked against the timed WebVTT with local speech recognition,
the recorder's text, and scene frames. All recognized speech overlapped a caption cue. The
walkthrough waveform check also found no audible interval over 220 ms outside its speech cues at
the chosen threshold. The existing overview's seven speech cues matched the voice-over and the
walkthrough now has 26 cues. Three placeholder cues now give the words for Alloy, Kore, and the
synthetic Voice Studio sample, with the truncated previews marked by ellipses. A final visual cue
describes the walkthrough's end card, and each transcript has an identifiable label and a short
description of the key visual actions. The descriptive transcripts do not constitute a separate
synchronized audio-description track.

In the local in-app browser, the keyboard path reached the reader, entered custom text, selected
Mark from the native voice picker, started and stopped local speech, played Heart and switched to
Bella, reached the Windows install choices, and opened the Features walkthrough transcript.
Playback and control names were verified in the DOM and accessibility tree. NVDA's log confirmed
the Speaking, Stopped, and invalid-length announcements. Invalid text returned focus to the
field. This was a targeted workflow check rather than a conformance test.

### Repeated LCP comparison

Using the same local gzip server, fresh contexts, and alternating order, Edge compared the
pre-audit and post-audit homepage and Install page. Desktop used three runs per variant and mobile
used five with latency 150 ms, 1.6 Mbps down, and 4× CPU slowdown.

| Page     | Desktop median before → after | Mobile median before → after | Highest mobile layout shift before → after |
| -------- | ----------------------------: | ---------------------------: | -----------------------------------------: |
| Homepage |                  216 → 216 ms |             1,164 → 1,196 ms |                              0.064 → 0.001 |
| Install  |                  220 → 228 ms |             1,268 → 1,296 ms |                              0.223 → 0.001 |

The mobile ranges overlapped widely. Changes of 28–32 ms within those ranges did not show a
meaningful LCP regression. The layout stability improvements held, so no further rendering
changes were made.

### Build guardrails

The build checks the 25 MB total and 12 MB individual-file budgets before an artifact can be
uploaded. It also rejects browser model weights, WASM and recognizable runtime and prototype
files. The largest current file is the 6.83 MB walkthrough, leaving room below each review
threshold. Staging scans every static HTML template, including the shared head and blog, plus
generated guides. It collects named references, while existing broken-link checks validate the
rendered pages. The production-mode candidate included both videos, both posters, both caption
tracks, guide tutorials, and all seven on-demand samples. GitHub Pages remains the sole website
host. A video-heavy month remains the main bandwidth risk.
