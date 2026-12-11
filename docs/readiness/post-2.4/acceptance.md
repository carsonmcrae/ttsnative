# Post-2.4.0 expansion acceptance

The [TTSNative backlog](../../backlog.md#verification-still-needed) tracks current verification
gaps. The [2.5.0 acceptance record](../2.5.0/acceptance.md) contains the later direct-channel
preservation and release evidence.

This record covers the feature branch and its isolated trial libraries. The current public direct build is 2.4.0. The release scripts derive 2.5.0 from the pending change file. The public U.S. Microsoft Store catalog reported 2.3.0.0 during the upgrade baseline check. [Microsoft product catalog](https://displaycatalog.mp.microsoft.com/v7.0/products/9PP3BKBDJP9R?market=US&languages=en-us)

## Feature acceptance

| Request                               | Delivered                                                                                                                                                                                                                                      | Evidence and limits                                                                                                                                                                                                                                                                                                     |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Help and tutorials                 | Sixteen offline guides, each with a screenshot, captioned video, transcript, troubleshooting and a link to the relevant control.                                                                                                               | The actual Kokoro dialogue-tag recording starts with an unassigned quote, saves a phrase, assigns a voice, and plays the line. The OCR recording shows the missing-prerequisite behavior and reviewed text. The phone guide shows setup in the browser.                                                                 |
| 2. Audio cache limits                 | A shared default and configurable bound with eviction, reservations across processes, protected in-flight clips and accurate cleanup results.                                                                                                  | Scoped coverage exercises concurrent processes, disk pressure and interrupted cleanup.                                                                                                                                                                                                                                  |
| 3. Storage management                 | Local categories, size, file counts, search, paging and explicit safe cleanup. Portable library backups can include completed and paused exports.                                                                                              | The real Edge cleanup removed eight Kokoro clips and recovered 1,653,498 bytes with zero failures. Original document and imported music hashes matched after cleanup. Temporary-file tests cover missing, locked, protected and unrecognized items.                                                                     |
| 4. Release history                    | Separate installed, development and available status, calendar-date checks and validation for release records.                                                                                                                                 | Release-history tests include a development build receiving matching published notes and opening an app with absent notes.                                                                                                                                                                                              |
| 5. Search and voice filters           | Stable layout and focus in global search, document search and Help. Library and Exports remain usable while queries change. Voice filters can reset and an in-flight preview can be canceled.                                                  | Browser captures at desktop and phone widths, plus tests for superseded responses and keyboard navigation.                                                                                                                                                                                                              |
| 6 and 6A. Document editing and export | Local text revisions preserve retained source bytes. History supports comparison, undo, redo, and restoring a prior revision. Export the original, or a selected revision as TXT, Markdown, DOCX or through the PDF print preview.             | An actual synthetic reader session exercised edit, history, undo/redo and downloads. Older imports whose source was discarded can export reconstructed reading text. DOCX preserves the supported basic document structure. Google Docs can open the exported Word file. Drive OAuth and direct upload remain separate. |
| 7. Comments                           | Private passage- and section-level comments with edit, visibility, deletion and passage navigation. Revision reanchoring retains unresolved notes for review.                                                                                  | The browser test edits passage text, preserves the original and shows detached comments. Local-agent access follows explicit search-consent and host privacy checks.                                                                                                                                                    |
| 8. Voice controls                     | Clears filters, keeps the comparison workflow accessible, and invalidates a failed preview so it can regenerate.                                                                                                                               | Verified with rapid successive previews, early cancellation, rejected media and reuse of valid audio.                                                                                                                                                                                                                   |
| 9, 9A and 9B. Reader performance      | Collapsible Reading settings, an efficient section-aware cast and media view, and actionable sentence navigation. Preset switching applies in one database transaction while protecting manual choices.                                        | Real Sherlock Holmes sections in Edge produced different chips. Selecting a line moved focus to that sentence. Browser latency and a 10-minute Kokoro/music run were measured on synthetic libraries. A distinct native test is required.                                                                               |
| 10. Built-in music                    | Added ambient piano and a quiet nature recording. Both build through the existing loop, normalization, crossfade and chunking process.                                                                                                         | All 208 joins and loop points across 19 tracks passed in Chromium and Firefox. Per-recording rights, sources and performer credits are in the music catalog. The separate [optional CC0 music ZIP](../../media/optional-music.zip) adds two WAV recordings for explicit import, with zero installer overhead.           |
| 11. Imported music and effects        | Import and manage PCM WAV files in Music & sound effects. Storage also lists the imported copies and offers eligible removal. Preview, tag, rename, set level/fade/loop, assign to books or sections, replace and remove the app-managed copy. | An Edge test measured the assigned audio being decoded and exercised pause and removal. MP3, FLAC and Ogg input remain outside the import path. Audiobook export contains narration.                                                                                                                                    |
| 12. Discussion #78                    | Diagnosed Kokoro's earlier explicit CPU selection. Added hardware diagnostics and verified an optional isolated Windows NVIDIA CUDA runtime with CPU fallback.                                                                                 | Real RTX 3080 kernel traces and audio are documented in [engine performance](../../guides/engine-performance.md). No contributor binary was used. A discussion reply is prepared for owner review. Additional drivers, AMD, Intel, Apple and installed channels need separate qualification.                            |

## Follow-up acceptance

- **Library, Exports, and reading controls.** The Library keeps its import routes, views, collections, folders and aligned counts. Library and Voice filters are collapsed until requested. Exports includes manuscript download history and audiobook jobs. The shared player starts expanded, can be resized, and asks before closing the current document. Real Sherlock Holmes tests exercised character casts and sentence navigation in the first and last sections.
- **Simple TTS.** Available from Documents. File upload and pasted text both stay outside the library, with a 6,000-character draft limit. Preview uses a sample and keeps the draft intact. The voice selector uses the ready application catalog, including imported and Voice Studio voices. The real browser trial exercised preview, playback, Word upload, editing, and leaving the page without saving a document. Voice-catalog tests cover installed engine states and user-created voices.
- **Voice Designer.** The optional local model supports preview, save and reuse. Harbor Narrator comes with the app and uses the same optional runtime. The RTX 3080 trial below verified a restored design in a fresh app process and in a cast export. The clean package install and long-form listening comparison need separate acceptance. [Voice Designer guide](../../wiki/Voice-Studio.md#design-an-original-voice)
- **Public website.** Standalone install, features, releases and blog pages, a recorded walkthrough, and an in-browser reader that lists on-device system voices. The pending desktop features are release-gated. Google and Bing processed the public sitemap. The review kit is available for outreach and the richer search reports are pending. [Website discoverability](../../guides/site-discoverability.md) · [Review kit](../../guides/ttsnative-review-kit.txt)

### Present-tense dialogue retest

The 2.4.0 feedback reported 58 of 78 cases succeeding. The retest used the same five case groups
and linked each reported nickname or title to its character. It passed all 78 cases, including all
79 quoted spans and all 78 checked narration ranges. Without the aliases, assigning the same
voice separately to several names produced 72 of 79 matching quoted spans. The app treats names as
distinct until the author links them because different characters can use the same voice. [Issue #116 retest](https://github.com/carsonmcrae/ttsnative/issues/116#issuecomment-7329713307)

A separate repository fixture uses original prose and covers 39 quote spans and 36 narration ranges,
including third speakers, missing evidence, conflicting cues and scene boundaries. All matched their
expected behavior, including cases that should stay unassigned. A Chromium test corrected the first
of two quotes in one sentence, reloaded the manuscript, and cleared the correction. Narrow server
tests also exercise the corrected voice plan in playback and MP3 export. [Reader guide](../../wiki/Reading-Documents.md)

## Recorded measurements

Source preview timings compare 2.4.0 with the feature branch on the same Windows host. They use the same models, repetitions and local synthetic data. These are observed machine measurements.

| Operation                                                  | Published 2.4.0 | Feature branch |
| ---------------------------------------------------------- | --------------: | -------------: |
| Voices navigation, five warm runs                          |         64.9 ms |        57.4 ms |
| Visible acknowledgement of Preview, five warm runs         |         46.5 ms |        38.9 ms |
| Start playback with a cold audio-cache entry, one run each |          5.50 s |         4.48 s |
| Repeat playback, five warm runs                            |         79.5 ms |        69.0 ms |
| Apply Sherlock Holmes immersive preset, three runs         |      1,290.6 ms |       305.0 ms |
| Recalculate the Sherlock preset report, three runs         |        685.0 ms |       317.5 ms |

On the RTX 3080, the same Kokoro warm sentence took 0.480 s on CPU and 0.099 s on CUDA. CUDA produced the same sample counts and 0.989–0.997 waveform cosine similarity. The production CUDA worker paid 8.068 s on its cold first request. Chatterbox's warm sample took 9.244 s on CPU and 2.005 s on CUDA. Start-up and sustained-memory behavior should be evaluated separately from warm generation. [Method and raw observations](../../guides/engine-performance.md)

The 10-minute Chromium listening comparison reached sentence 110 of 540 in both runs without page errors. The renderer started at 143 MB in both, peaked at 209 MB on 2.4.0 and 213 MB on the feature build, and settled to 204 MB and 206 MB after a minute paused. Post-GC JavaScript heap finished at 10 MB in both. Native renderer memory rose during both runs. A longer test on the final Windows build remains open.

## Hardware qualification limits

- The processing-device setting applies to new speech. Import and OCR use CPU, and export uses the selected engine for narration and CPU for encoding and file assembly. The speech queue gives playback priority over queued export sentences. A sentence in progress finishes before the next one starts.
- Automatic follows the engine's runtime preference and fallback rules. It does not benchmark devices on the user's machine. Workload limits apply separately to parsing, OCR, synthesis and exports. Cross-workload resource budgets and adaptive power profiles remain open.
- AMD, Intel and Apple Silicon detection is best effort. CPU narration is the available path on those systems. DirectML, Windows ML, OpenVINO, CoreML and the other backend candidates in the [engine performance matrix](../../guides/engine-performance.md) still need real-model qualification. Chatterbox's packaged Apple Silicon install uses CPU.
- The Kokoro CUDA installer blocks the download when every reported NVIDIA device is known to be incompatible with the CUDA 13 runtime. Hardware must meet compute capability 7.5 and driver family 580. When compatibility data is unavailable, the app retains the staged model execution check before activation. The local RTX 3080 reported capability 8.6 and driver 621.40 and passed the preflight. Legacy cards and driver branches were covered by fixtures. CPU remains available on supported systems. [NVIDIA CUDA 13 release notes](https://docs.nvidia.com/cuda/archive/13.0.0/cuda-toolkit-release-notes/)
- Chatterbox Auto and Prefer GPU fall back to CPU after a worker failure, recognized accelerator out-of-memory, or a documented CUDA driver or kernel incompatibility. Require NVIDIA CUDA reports the failure to the user. The new driver and kernel cases passed controlled worker and server tests. Actual older GPUs still need qualification.
- Repeat CUDA install, synthesis, fallback, removal and preference preservation on the exact direct installer and Store candidate. The current RTX 3080 evidence comes from source-based runs.

A fresh source check on the Ryzen 9 5950X passed 54 targeted hardware, worker and synthesis tests.
Real Kokoro CPU inference generated 2.12 seconds of audio in 0.60 seconds on its warm sentence,
with all expected word timings. The tests used synthetic input and did not exercise installed packages.

The NVIDIA preflight change passed 79 targeted engine tests and reached 100% statement and branch
coverage in its two changed server modules. The local provider inventory showed the RTX 3080 as
the only physical GPU. AMD, Intel and Apple GPU inference remain unqualified. Their absence in this
trial is a hardware limitation. The locked Kokoro runtime chosen for the local benchmark used CPU.

The isolated ONNX Runtime DirectML 1.24.4 probe initialized its provider on the RTX 3080. The pinned
Kokoro model then failed on its first sentence at `/N.1/pool/ConvTranspose` with `0x80070057`.
Disabling graph optimizations yielded the same failure. The ONNX Runtime 1.32.0 CPU control
generated 2.124 seconds of valid 24 kHz audio with complete word timing. DirectML remains a
qualification candidate, and this result supplies no physical AMD, Intel or Apple GPU evidence.

### Playback while exporting

A paired source trial in Edge used real Kokoro CPU synthesis and fresh audio cache entries on the
Ryzen 9 5950X with 63.92 GiB RAM. With an 88-sentence export advancing from 1 to 10 completed sentences,
the reader still played through 12 measured transitions. Neither run had an underrun during a sentence
or a page error. Export contention increased the delay between sentences. The export completed and
returned a 28,630,558-byte WAV with a duration of approximately 596.5 seconds.

| Measurement          | No test export | Concurrent export |
| -------------------- | -------------: | ----------------: |
| Play to first audio  |         2.28 s |            4.06 s |
| Median sentence gap  |         0.42 s |            1.51 s |
| Longest sentence gap |         0.58 s |            2.27 s |

This was one pair on the available host. A separate export-first run restricted the server to four
logical processors on that host. It hit the 180-second harness limit before all 12 transitions were
recorded. The last observed reader index was 11 and export progress was 2 of 88 sentences. In a
shorter repeat, first audio took 77.10 seconds with six transitions targeted and an export running.
The first clip ended. No complete transition into the next clip was recorded by the 110-second
deadline. The follow-on control took 55.57 seconds to first audio and recorded one 29.68-second
gap before the same deadline. It started when the export reported canceled, and a render already
running could have been finishing. Both runs show a performance risk under process affinity.
They cannot isolate the cause or quantify the export penalty on an older physical PC. Older PCs
and the current installed release candidate remain unverified.

The follow-up isolated ONNX Runtime's intra-operation thread spinning. On the same four-processor
affinity, disabling spinning reduced the median real Kokoro render from 5.89 to 0.85 seconds
without changing the thread-pool size. The CPU session now uses that setting. A fresh fixed-code
browser trial completed all six transitions in both arms. First audio measured 2.29 seconds without
the export and 3.56 seconds during it. Median sentence gaps were 0.37 and 0.46 seconds, and the
longest gap during export was 0.74 seconds. There were no mid-clip waits or page errors. The export
advanced from one to seven of 88 sentences during the listening window. This is a process-affinity
test on the Ryzen host, with genuine older hardware still outstanding. The constrained export
finished and its entire 596.47-second WAV decoded successfully. The unrestricted follow-up also
completed all six transitions, with median gaps of 0.32 seconds without and 0.35 seconds during
the export.

The inference suite ran against the existing project interpreter and local models with 17 passing
checks. Seven optional Chatterbox and opt-in performance cases skipped. Separate worker and server
tests exercised the new Chatterbox fallback with controlled CUDA compatibility errors.

The optional [Voice Designer trial](../../research/voice-designer.md#local-trial-results) ran on
the RTX 3080 using verified Qwen checkpoints in an isolated runtime. It produced three previews
and rendered four passages plus a repeat using one saved reference. The source app then used those
verified model files in a separate library to generate two new auditions, play one in Chromium,
and save it. Chromium then read a new sentence with the saved voice, assigned it to Mara while
Kokoro read the narration, and downloaded a WAV audiobook. The decoded export matched all 109,360
PCM frames from cast playback at 24 kHz. After restart, the app kept the saved voice and cast,
rendered a fresh Harbor Narrator sample, and exported the cast as M4B. The built server wheel
contains the exact Harbor Narrator reference and transcript. A separate small-package test
exercised the pinned installer flags and built the SoX wrapper with uv offline. A fresh full pack
download and installation in the two current Windows packages remain open.

The integrated source, with the Windows platform detection correction, also generated two new
auditions (2.40 and 2.56 seconds) on the RTX 3080 using the already installed verified models. A
526,056-byte essential backup restored the chosen voice ID, reference WAV, exact transcript, and
character assignment in a separate library. A newly started app using that library synthesized an
uncached sentence on CUDA and exported a 5.031-second cast WAV. All 90,512 newly generated Qwen
frames and 30,239 Kokoro narration frames matched the decoded export. This exercises a real restored
voice with source builds. It leaves the clean pack install and installed-package trial open.

## Data preservation and packaging

- The exact public 2.4.0 direct installer passed a clean Windows 11 guest installation and launched. The same installed application seeded and re-opened a synthetic library with documents, a real voice recording, metadata, a completed export and a paused export with saved sentences. [Published build acceptance](../2.4.0/acceptance.md)
- The actual published 2.3.0 direct app verified and installed its 2.4.0 update through the updater and reopened the same synthetic document. Both versions were from the public download channel.
- The new source tests exercise an actual SQLite snapshot, abrupt termination inside a migration, portable file integrity, unavailable disk space, and activation in a separate fixture profile. In Chromium, a real 410,062-byte ZIP upload recovered a separate verified library and preserved newer activity in the active library. This evidence applies to the temporary source library. [Safety details](../../guides/data-safety.md)
- The direct Windows 11 rehearsals used official historical 2.1.0, 2.2.0 and 2.4.0 baselines, each seeded through the installed app. The 4332958 CI development installer reopened all three seeded libraries after in-place updates. Their receipts record matching original and extended fixture data and reopening both restored libraries in the installed app. These rehearsals apply to that earlier development installer. [Desktop checks and test installer](https://github.com/carsonmcrae/ttsnative/actions/runs/46704480118)
- The cached 4332958 CI NSIS (merge checkout `a20bff1a60`) also passed a same-version reinstall in a disconnected Windows 11 guest. Installer exit code was 0. The native Library reopened with five fixture documents, local health and documents endpoints answered, and the bundled Kokoro model returned 164,876 bytes of newly synthesized audio. This development build predates the current source changes. No Microsoft account was used.
- Implementation commit `654ca01769be17ef43d21a7ce7636bf63d73ff14` passed the clean installer smoke test, persistence across restart and crash, low-space refusal, Store package build and the signed test-key update on Windows CI. Its full real-model and browser workflow also passed. These CI installers are development packages. [Desktop](https://github.com/carsonmcrae/ttsnative/actions/runs/46707204371) · [Inference and browser tests](https://github.com/carsonmcrae/ttsnative/actions/runs/46707186833)
- The offline Store fixture tested the cached 4332958 CI MSIX (merge checkout `a20bff1a60`). Windows rejected deployment with `0x800B0100` because the artifact has no package signature. The existing `2.3.0.7` package remained installed and reported signature kind `Developer`. This verifies the offline failure and preserves the private fixture. The case needs a signed MSIX and an authentic Store-installed baseline for a Store-channel upgrade. No Microsoft account was used.
- A follow-up confirmed the offline fixture has an expired, public-only developer signer and no matching private key. Verified Microsoft SDK tools are available in the prior release cache. The current source still requires a complete native build toolchain or a CI build from its finalized ref, plus signing for installed MSIX validation. The fixture was powered down with its optical drive restored.
- The integrated development run at `e04ecab` built both Windows packages, passed the clean direct-install and persistence smoke checks, and exercised a verified update using a throwaway key. The production candidate requires its own signed artifacts and preservation receipts. [Windows desktop CI](https://github.com/carsonmcrae/ttsnative/actions/runs/46766271855)
- [ ] Qualify the exact new direct installer from the current published direct build, 2.1.0 and 2.2.0.
- [ ] Qualify the exact new MSIX against an officially acquired current published Store build.
- [ ] Verify the same protected data through restart, failure recovery, backup restoration and use of the restored app for each installed trial.
- [ ] Attach final report URLs and the passing quality-gate evidence for the PR head and final release candidate. Record any test with actual limited scope, such as browser print preview.

Use [the installed trial procedure](../../guides/windows-preservation-trial.md) and [the permanent data-safety gate instructions](../../guides/data-safety.md) to record new results.

## Browser accessibility spot checks

On Windows Chromium, the Library reflowed from 1,600 to 640 CSS pixels, covering the horizontal
space available at 80% through 200% zoom in a 1,280-pixel window, and at a 360-pixel phone size.
Voices, Storage, and Exports also fit their sampled desktop and phone widths. Keyboard checks
covered the player grip, document-close confirmation and focus return, and global search.
The grip’s target measured 24 CSS pixels after the correction. The sampled routes and the active
reader at 640 by 500 had no serious or critical findings in the automated axe checks. This covers
Chromium reflow and keyboard interaction. Native WebView2 zoom and a screen-reader pass are separate.

All 16 Help video and poster files decoded, and the captions stayed within each video's duration.
Importing, reading, voices, audiobook exports, scanned PDFs, Storage, and Backup and Recovery were
re-recorded in the integrated interface. The remaining demonstrations show the earlier app shell.
Their illustrated steps were checked against the text guides. Help explains Simple TTS and Voice
Designer in text. The updated videos were captured with synthetic documents and recordings.
