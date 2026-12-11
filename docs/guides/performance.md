# Performance

Measured with [`tests/perf/benchmark.py`](../../tests/perf/benchmark.py) on 2026-10-19:
**Windows 11, AMD Zen 3 desktop CPU (32 logical cores), 64 GB RAM, NVIDIA RTX 3080 (10 GB),
Python 3.12.10.** This benchmark used the CPU for Kokoro and the GPU for Chatterbox.
The [engine performance guide](engine-performance.md) records the later Kokoro CUDA measurements.

| Measurement                                       | Result                                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Server cold start (process spawn → healthy)       | 4.0 s                                                                                |
| Kokoro model load (background warm-up at startup) | 1.4 s                                                                                |
| First sentence after load (~70 characters)        | 1.06 s                                                                               |
| Median sentence latency (~70 characters)          | 0.88 s                                                                               |
| Long document: 100 sentences                      | 9.2 min of audio in 117.5 s — **real-time factor 0.21** (≈ 5× faster than listening) |
| CPU during long synthesis                         | ≈ 49 % of all cores                                                                  |
| Peak server memory (RSS) during synthesis         | ≈ 700 MB                                                                             |
| Cached sentence over HTTP (median of 20)          | 71 ms                                                                                |
| Extract a 300-page text PDF (sandboxed)           | 2.25 s                                                                               |
| Chatterbox Turbo load + first clip (GPU)          | 20.4 s                                                                               |
| Chatterbox Turbo synthesis (GPU)                  | real-time factor 0.58                                                                |
| Web app bundle (main chunk, gzip)                 | ≈ 125 KB; each page is lazy-loaded                                                   |

In the browser, the first sentence of a new document typically starts playing about a second after
pressing Play (the API smoke test measured 0.4–0.8 s per uncached sentence); prefetching keeps three
sentences ready, so playback continues without gaps on this hardware.

## Memory in long listening sessions

Measured with [`tests/perf/long-listening.mjs`](../../tests/perf/long-listening.mjs)
(`npm run perf:listening`) on 2026-10-22, same machine: Playwright's Chromium 153, the production
build served by `ltts serve`, Kokoro `af_heart` at 1×, and a pasted document of 1,480 sentences (about
12 sentences a minute). Every sample follows a forced garbage collection. The figures are the private
memory of the page's own browser process; the GPU, audio, network and browser processes stayed flat in
every run.

| Session                                                                  | Start  | 20 min | Peak             | End              |
| ------------------------------------------------------------------------ | ------ | ------ | ---------------- | ---------------- |
| Narration, 115 minutes                                                   | 156 MB | 258 MB | 429 MB (min 115) | 429 MB (min 115) |
| Narration, 60 minutes                                                    | 147 MB | 243 MB | 405 MB (min 50)  | 381 MB (min 60)  |
| Narration with background music, 60 minutes                              | 205 MB | 303 MB | 455 MB (min 52)  | 439 MB (min 60)  |
| Bare page: the same sentence audio on one `<audio>`, no app, 115 minutes | 120 MB | 196 MB | 362 MB (min 114) | 349 MB (min 115) |
| Bare page, 20 minutes                                                    | 116 MB | 192 MB | still rising     | 192 MB           |
| Bare page, clearing the element's source between sentences, 20 minutes   | 123 MB | 196 MB | still rising     | 196 MB           |

- **Where it grows.** Most of the observed growth is outside the measured JavaScript heap, which
  stayed at 9–17 MB for the whole session.
- **Bare playback also grows.** A page that plays the same files on a single audio element grew
  4.3 MB a minute for the first 50 minutes against the reader's 5.3 MB, bending at the same point.
  Clearing the element's source between sentences produced similar growth. The player keeps
  metadata for a few sentences around the current one and cancels the rest. The server sends
  sentence audio with `Cache-Control: no-store`. These tests reproduce most of the growth outside
  the reader UI and leave the underlying allocations unidentified.
- **Growth slowed around minute 50.** In the 115-minute reader session, private memory rose from
  156 MB to 399 MB in the first 50 minutes and from 399 MB to 429 MB over the next 65 minutes.
- **The size of the app's contribution is unknown.** The late growth rates for the reader and the
  bare page differed by roughly 15 MB/hour in this comparison. The measurement compares whole
  renderer processes and leaves the underlying allocations unidentified. The reader held the same
  6,288 DOM nodes from the first sentence to the last. The measured rates apply to these runs and
  may vary on other machines, browser versions and longer sessions.
- **Background music** raised the one-hour reading by 58 MB in these runs, close to its 58 MB
  starting difference. The music engine keeps two decoded tracks.
- **Little comes back while the page is open.** A minute's pause releases 18 MB of the page's process
  at most, and a simulated critical memory-pressure signal then releases 4 MB more at most.

The reader's private process memory peaked at 405 MB in the one-hour Chromium run and 455 MB with
background music. All Chromium processes together used 600–660 MB after one hour and about 650 MB
near the end of the 115-minute run. This comparison covered desktop Chromium at 1×. The browser's own
`performance.measureUserAgentSpecificMemory()` needs a cross-origin-isolated page, which TTSNative is
not (it sends `Cross-Origin-Opener-Policy` but no `Cross-Origin-Embedder-Policy`), so the JavaScript
heap figure comes from the DevTools protocol instead.

In a [later installed Windows diagnostic](../research/pr-131-acceptance.md#installed-windows-playback-memory),
WebView2 renderer private memory went from 89 MB to 365 MB by minute 50. After the test resumed
from a guest timing interruption, the same renderer was at 153 MB at the end of narration, 117 MB
after closing the reader, and 78 MB after a document reload. These readings show that the
process can reclaim part of the memory. Long-session memory on the released build and a reliable
memory ceiling remain unmeasured.

The reader releases the loaded clip and cancels obsolete prefetch when narration finishes, the sleep
timer stops between sentences, the listener changes position while paused, or the reader closes.
Ordinary Pause keeps the current clip ready to resume. When an active seek or a voice or pace change
must wait for sentence audio, the obsolete source is released immediately. A ready prefetch can
still replace it directly. A generation failure also cancels pending prefetch while keeping prepared
results available for retry. Focused Chromium playback observed the source clearing and the media
ready state resetting to zero after a sleep boundary and natural finish, with saved position and
replay working after cleanup.

A five-cycle follow-up on Chromium 159 used the same controller and real audio element throughout
each run. It served synthetic WAV files locally and simulated synthesis delays and failures. Each
cycle played several clips, paused and resumed, sought, retried a failure, closed, and reopened.
Before the fix the old source remained attached during all five slow and failed seeks, with three
live prefetches after each failure. The updated controller had an empty source during the wait and
zero live prefetches after each failure. All closes in both runs cleared the source, reduced its
ready state to zero and emptied the controller cache. Late responses left the reopened session and
saved reading position intact.

Renderer private memory grew from 82.84 to 87.37 MB before the fix and from 83.41 to 87.98 MB after
it, measured before playback and after the fifth close. The post-collection JavaScript heap went
from roughly 0.78 to 1.11 MB in both runs. Both runs played the same clips and made 25 WAV requests.
The tracked sources, cache entries and live requests did not build up between sessions. The short
test showed similar process memory growth and leaves sustained narration and native allocation
behavior open.

A short follow-up on Chromium 159 played the same 40 seconds of synthetic PCM in separate
browser processes. The table reports total renderer private memory.

| Audio source              | Start | At completion | After source release | After reload |
| ------------------------- | ----: | ------------: | -------------------: | -----------: |
| 160 unique clip URLs      | 80 MB |         88 MB |                88 MB |        83 MB |
| Two alternating clip URLs | 80 MB |         83 MB |                83 MB |        83 MB |
| One continuous WAV        | 78 MB |         87 MB |                87 MB |        81 MB |

Renderer process IDs stayed the same through reload. Source release cleared all three audio
elements, and reload reclaimed some private memory in every lane. The two-URL lane also made
fewer requests, so this test cannot separate URL reuse from fetch behavior. The continuous source
still grew over this short run. These data leave an hour-scale advantage for audio batching
unverified.

Long-session renderer growth is a low-priority performance observation. Bare audio playback
reproduced much of the growth, the JavaScript heap stayed stable during the long runs, growth slowed
during extended playback, and WebView2 reclaimed memory. The allocation sources, TTSNative's
contribution, and the long-session memory ceiling remain uncertain. Revisit this during release
acceptance if installed-app testing shows sustained growth without a plateau, memory exhaustion,
degraded playback, or significant problems on lower-memory devices.

The targeted follow-up found avoidable allocation during rapid chapter navigation. Section requests
now stop when the last view using them leaves, and completed chapters remain available for revisits.
In a synthetic query-cache test with 12 rapid visits to 1,000-sentence chapters, the old code decoded
and cached all 12 responses (2.20 MB of serialized text). The new code canceled the 11 abandoned
responses and cached the final chapter (0.18 MB). These figures are payload sizes. The review also
confirmed that narration uses one audio element and a bounded window of prepared sentences, and that
the server cache and decoded music and sound-effect caches have size limits. The cause of the
remaining long-session renderer growth remains open.

## Search in long documents

The server now counts matching sentences as it reads them from SQLite and retains only the hits it
will return for normal searches. The search still returns the exact total in reading order and uses
the same Unicode and whitespace matching.

In a warm SQLite fixture with 18,000 sentences and a 200-hit cap, a term matching every sentence
took a median 46.6 ms before and 46.7 ms after across 48 alternating runs per version. The 95th
percentile was 50.6 ms before and 51.4 ms after. Separately, peak traced Python allocations fell from
5.92 MiB to 0.15 MiB, and peak live SQLite row objects fell from 18,000 to 202. Serialized results
matched across high-frequency, Unicode, whitespace and no-match cases. These are measurements of
the repository call with synthetic data.

## Rendering long chapters

A production Chromium 159 prototype skipped rendering sentence controls whose inputs stayed the same.
In six alternating pairs with a 1,200-sentence chapter, 4× CPU throttling, and 40 controlled audio
clock updates per run, median browser task time was 1.81 seconds before and 1.54 seconds with the
prototype. Three pairs favored each version. The 100-sentence control was approximately flat, and
the two versions each made four audio preparation requests. The run-to-run variation leaves the
prototype's effect on rendering latency uncertain.

The follow-up limits React updates to the affected groups of sentences and keeps the full chapter
in the DOM. In six alternating Chromium 159 pairs with 4× CPU throttling, a 2,500-sentence chapter
with an 800-sentence paragraph used 2,019 ms of median scripting time for 24 controlled word updates
before the change and 839 ms after. Median main-thread task time fell from 3,584 ms to 2,511 ms, and
the median per-run 95th-percentile frame delay fell from 179 ms to 128 ms. In a 1,200-sentence control
with shorter paragraphs, median task time fell from 1,168 ms to 738 ms across three pairs.
A separate instrumented React pair measured 1,696 ms of commit time before and 334 ms after for
the 24 word updates. That pair used profiling builds, which add overhead.

The dense paragraph still took about one second of aggregate layout work across its 24 updates.
All runs kept the same sentence nodes, made the same audio preparation requests, and scrolled to
each of the five seek targets. Sampled event-listener counts after the word updates were lower in
all six dense-chapter pairs. JavaScript heap samples varied with normal garbage collection. After
navigating away, the chapter's sentences were removed from the DOM in both versions.

A diagnostic on the integrated build kept the same dense chapter and 24 word updates. The existing
word spans used 1,104 ms of layout and 264 ms of paint. A CSS range underline used 35 ms of layout
and 122 ms of paint, and a sentence-only control used 28 ms of layout and 25 ms of paint. Each mode
ran once and made the same four audio preparation requests. A production range implementation
would need to map ignored text correctly, preserve selection and accessibility, and support
browsers without the highlight API.

## Filtering a large Library

The Library reuses card rendering when the card's inputs stay the same. It still refreshes the
relative timestamps when the list renders. In eight alternating pairs on Chromium 159 with 4× CPU
throttling, a synthetic 500-document Library filtered to 50 matches in a median 583 ms before and
202 ms after. Every pair favored the new implementation. Median cold Library readiness was 2.41 s
before and 2.52 s after across runs, with a median paired change of 41 ms slower. The fixture had
both recent and older documents, and some had saved reading progress.

A follow-up used synthetic documents in real SQLite libraries with collections, folders, progress,
and local covers on one third of the documents. Reusing the date formatter improved every
paired run in Chromium with 4× CPU throttling. In six pairs with 500 documents, median cold time
to the painted Library fell from 2,549 ms to 2,446 ms and filtering fell from 272 ms to 177 ms.
In six pairs with 1,000 documents, those medians fell from 4,616 ms to 4,272 ms and from 588 ms
to 348 ms. Cold readiness at the 90th percentile fell from 2,787 ms to 2,669 ms at 500 documents
and from 4,878 ms to 4,507 ms at 1,000. Layout, node counts, and sampled JavaScript heap stayed in
the same range. React rendering and layout remain the principal costs when opening the full list.

Deferring card menu contents until first use had inconsistent startup results in four alternating
Chromium pairs with 1,000 documents and 4× CPU throttling. Two pairs favored each version. The
median paired cold-paint time rose by 133 ms, and the median paired filtering time fell by 21 ms.
Cold JavaScript heap fell by about 0.60 MB and DOM node counts stayed the same. Both builds passed
keyboard activation, focus return, selection, and drag-payload checks. The prototype was deferred.

## Startup and release notes

A release-note prototype kept the current note available at startup and moved the historical notes
to Settings. In 12 alternating pairs on Chromium 159 with 4× CPU throttling and an empty Library,
it moved 27,052 bytes off the cold startup path and added 34,604 bytes when opening About in
Settings. Cold navigation reached a usable Library in a median 1,145 ms before and 1,127 ms with
the prototype. The 90th percentile rose from 1,178 ms to 1,216 ms. The median cold main-thread
time fell from 902 ms to 854 ms across runs. The median paired changes were within 3 ms for both
Library readiness and main-thread time. Startup JavaScript heap stayed near 6.29 MB. Cold
About opened in a median 148 ms before and 139 ms with the prototype. Repeat visits reused the
cached scripts, and both builds could show a past release note offline after the service worker's
cache was primed. In six unthrottled pairs, median cold Library readiness was 534 ms before and
544 ms with the prototype. The estimated active Windows renderer's private memory at cold startup
was 54.58 MB before and 53.92 MB with the prototype. The smaller initial transfer produced an
uncertain effect on Library startup time.

## Playback during audiobook export

In a Windows Chromium control with real Kokoro and the server pinned to four logical CPUs,
Play-to-audio took 1.73 s alone, 6.07 s with one export active, and 5.66 s with one export active
and two queued. Live requests moved ahead of the queued work once the worker was free. A real
Kokoro clip that an export had already started took about five seconds to finish. In the normal
sentence fixture, each next clip was prepared before the previous one ended.
An export producing 102.2 seconds of audio took 33.9 seconds alone and 46.9 seconds alongside
narration. In the cancellation controls, the canceled jobs released their workspaces, cache leases
returned to zero, and the export left in the queue completed. These measurements are from isolated
synthetic books and a real engine.

Voice preparation now reads each built-in voice catalog once and checks Kokoro model readiness once
per catalog. In 24 interleaved calls per version with the installed model, median voice-lookup time
fell from 310 ms to 5.8 ms and the 95th percentile fell from 410 ms to 7.8 ms. The selected voices,
language codes, and unavailable-engine errors matched. A separate real export pair reduced median
per-request preparation from 821 ms to 234 ms. Background CPU load varied between those runs and
the results leave end-to-end first-audio latency under export contention uncertain.

After the voice lookup change, an integrated-build run with uncached narration reached audio in
1.34 seconds alone and 4.37 seconds during a fresh export. The playback request spent 2.76 seconds
waiting for the active Kokoro call. The four-logical-CPU Windows Chromium fixture then replayed four
prepared narration clips during a fresh export in two alternating pairs. Median Play-to-audio fell
from 2.45 seconds to 0.88 seconds. The individual runs were 2.30 and 2.59 seconds before, and 0.90
and 0.85 seconds after. A cached narration or prefetch request can now read its reserved clip while
the export uses the model. Uncached playback still takes priority at the next scheduler boundary.

All four clips matched their expected WAV bytes and saved progress matched across the runs. There
were no mid-clip stalls. The measured waits at clip boundaries ranged from 53 to 130 ms before and
66 to 110 ms after. Each run included two queued exports. Canceling the active export and one
queued export released their workspaces, the survivor produced a decodable MP3, and no audio cache
leases remained. The active model call was allowed to finish. The surviving job took about 5.32
and 5.88 seconds from running to success before, and 6.06 and 5.28 after. Startup for uncached
clips remains dependent on how long the active model call runs.

Without an export, two alternating pairs of uncached clips in the same warmed Kokoro process
started in 1.60 and 1.16 seconds before, and 1.23 and 1.18 seconds after. The added cache-miss
lookup took about 5 ms. Differences in model time accounted for most of the variation. This
small sample showed no meaningful slowdown in ordinary playback.

## Expectations on other hardware

These figures are from one machine; nothing else was measured. Kokoro is light, so typical modern laptop
CPUs should still synthesise faster than real time, but older or low-power CPUs may not keep up with
continuous playback at high playback speeds. Chatterbox on CPU is expected to be slower than real time —
the app recommends a GPU install when an NVIDIA card is detected. Long exports run in the background at
lower priority than live playback.
