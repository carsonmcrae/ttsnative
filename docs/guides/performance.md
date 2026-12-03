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

## Expectations on other hardware

These figures are from one machine; nothing else was measured. Kokoro is light, so typical modern laptop
CPUs should still synthesise faster than real time, but older or low-power CPUs may not keep up with
continuous playback at high playback speeds. Chatterbox on CPU is expected to be slower than real time —
the app recommends a GPU install when an NVIDIA card is detected. Long exports run in the background at
lower priority than live playback.
