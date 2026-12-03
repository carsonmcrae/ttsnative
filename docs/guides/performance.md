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

- **Where it grows.** All of it is in the page's process, outside JavaScript: the JavaScript heap stays
  at 9–17 MB for the whole session.
- **Bare playback also grows.** A page that plays the same files on a single audio element grew
  4.3 MB a minute for the first 50 minutes against the reader's 5.3 MB, bending at the same point.
  Clearing the element's source between sentences produced similar growth. The player keeps
  metadata for a few sentences around the current one and cancels the rest. The server sends
  sentence audio with `Cache-Control: no-store`. These tests reproduce most of the growth outside
  the reader UI and leave the underlying allocations unidentified.
- **It slows down, but does not stop.** For the first 600 sentences or so (50 minutes at 1×) the reader
  grows about 5 MB a minute and ends up about 250 MB above the start. After that it grows about 0.5 MB a
  minute: in the 115-minute session, from 399 MB at minute 50 to 429 MB at minute 115. At that pace each
  further hour adds about 30 MB.
- **The app's own share is small.** After the bend the bare page grows 0.2–0.3 MB a minute, so the app
  adds about 15 MB an hour of its own, also outside JavaScript. The page does not grow with it: the
  reader keeps the same 6,288 DOM nodes from the first sentence to the last, and its event listeners
  (React's click handler on each sentence) are replaced and collected, not added. Where those 15 MB an
  hour go was not traced; a Chromium memory-infra trace would break the page's process down further.
- **Background music** adds a constant 50–60 MB, the two decoded tracks the music engine keeps; it does
  not add growth.
- **Little comes back while the page is open.** A minute's pause releases 18 MB of the page's process
  at most, and a simulated critical memory-pressure signal then releases 4 MB more at most.

For planning: a reader tab in Chromium reaches about 400 MB in its first hour, or about 450 MB with
background music, and then adds about 30 MB an hour. All of Chromium's processes together used
600–660 MB after one hour and about 650 MB after two. This comparison covered desktop Chromium
at 1×. The browser's own
`performance.measureUserAgentSpecificMemory()` needs a cross-origin-isolated page, which TTSNative is
not (it sends `Cross-Origin-Opener-Policy` but no `Cross-Origin-Embedder-Policy`), so the JavaScript
heap figure comes from the DevTools protocol instead.

In a [later installed Windows diagnostic](../research/pr-131-acceptance.md#installed-windows-playback-memory),
WebView2 renderer private memory went from 89 MB to 365 MB by minute 50. After the test resumed
from a guest timing interruption, the same renderer was at 153 MB at the end of narration, 117 MB
after closing the reader, and 78 MB after a document reload. These readings show that the
process can reclaim part of the memory. Long-session memory on the released build and a reliable
memory ceiling remain unmeasured.

The reader releases the loaded clip and cancels obsolete prefetch when narration finishes,
the sleep timer stops between sentences, or the listener moves to another playback position
while paused. Ordinary Pause keeps the current clip ready to resume. A focused Chromium check
observed the audio source clearing and its ready state resetting to zero after the sleep boundary
and natural finish, while the saved position and replay continued to work. This verifies resource
cleanup at those stops. Sustained playback memory still needs a longer comparison.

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

## Expectations on other hardware

These figures are from one machine; nothing else was measured. Kokoro is light, so typical modern laptop
CPUs should still synthesise faster than real time, but older or low-power CPUs may not keep up with
continuous playback at high playback speeds. Chatterbox on CPU is expected to be slower than real time —
the app recommends a GPU install when an NVIDIA card is detected. Long exports run in the background at
lower priority than live playback.
