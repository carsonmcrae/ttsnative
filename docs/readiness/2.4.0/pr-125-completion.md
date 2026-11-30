# PR #125 completion and acceptance

Baseline audited at 83ca5922617866f45db813cdca5a54955442ee7a. The PR targets 2.4.0 through its minor change file. The baseline had 20 passing GitHub checks and no review comments. Issue #116 had no subsequent public comments. See [PR #125](https://github.com/carsonmcrae/ttsnative/pull/125), [issue #116](https://github.com/carsonmcrae/ttsnative/issues/116), and the [change file](../../../.changes/codex-launch-readiness.md).

The owner’s completion briefs add the author workflow, competitive gaps, onboarding, Help & Tutorials, global search, and public discoverability to the same PR. Final evidence below applies to the revision recorded with each check. [Website audit and measurement](../../guides/site-discoverability.md)

| Requirement                                                                                                            | Source                 | Baseline                                                                                                          | User impact                                                                          | Work needed                                                                                         | Surfaces                                    | Verification                                                          | Disposition                                                                            |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Present- and past-tense attribution, unusual punctuation, continuous quotes, action beats, aliases and recurring casts | #116, brief §§3–10     | Partial. Exact forms, one speaker per line, paragraph-wide carry                                                  | Independent quotes can inherit the wrong voice                                       | Normalize inflections conservatively, track quote spans, add explicit aliases, rank review clues    | Reader, export, API, docs                   | Original corpus, held-out baseline comparison, generated audiobook    | Implemented. See issue #116 evidence.                                                  |
| Cast review, search, context, direct correction, reusable casts and manual precedence                                  | #116, brief §§6–8      | Manual per-sentence review and voice presets                                                                      | Authors sift through long manuscripts without chapter filters                        | Add search, surrounding text, chapter navigation, safe correction history, and alias-aware presets  | Reader, export, API, docs                   | Route and UI tests, original author scenario                          | Implemented with sentence-level manual overrides.                                      |
| Scanned PDF workflows and import security                                                                              | PR, brief §11          | Optional Tesseract, 20-page review, edited import, 45-second call bound                                           | Mixed PDFs work. One failed page may discard other review results                    | Preserve partial results, test realistic layout, consider resumable bounded drafts                  | Windows, browser, mobile, API, docs         | Real OCR when installed, fixtures for safety and failure recovery     | Implemented. Actual Tesseract and review verified.                                     |
| Batch MP3/M4B, per-book settings, restart and retry                                                                    | PR, brief §12          | One running plus four waiting, and per-job pause/resume                                                           | A small batch works. Shared options and capacity limit series production             | Reuse export requests and bound work, test chapter/cast/cache/error paths                           | Windows, browser, mobile, API, docs         | Mixed jobs, restart, real MP3 and M4B                                 | Implemented. Actual MP3/M4B and queue verified.                                        |
| Genuine word timing and reading appearance                                                                             | PR, brief §§13,25      | Measured English Kokoro timing with sentence fallback, repeat and existing typography                             | Readers can follow along. Mixed voices and changed text use fallback                 | Check alignment cases, accessible highlight and pause controls                                      | Windows, browser, mobile, docs              | Real synthesis, browser and accessibility tests                       | Existing timing scope preserved. Installed check pending.                              |
| Convenient and safe file entry                                                                                         | PR, brief §14          | Windows associations and same-instance dispatch, multi-file picker, paste, web import, paired HTTPS Android share | Most workflows work. Rapid native opens can replace a pending file                   | Bound handoff, cover filename edge cases, retain physical share-sheet acceptance                    | Windows, browser, mobile PWA, docs          | Packaged application and OS/device testing                            | Existing entry points validated separately. Rapid-open and physical share remain open. |
| Record and compare a pronunciation, import/export dictionaries, reusable scoping                                       | Brief §§15,25          | Typed respelling, document/library scopes, previews                                                               | Can fix spelling. No microphone reference workflow or local recognizer               | Offer local reference comparison if safe. Validate scope and import/export before adding            | Reader, settings, export, API, docs         | Browser mic consent, round-trip rules, real synthesis                 | Reference and portable rules implemented. Local ASR deferred.                          |
| Explicit, data-preserving preference reset                                                                             | Brief §16              | Appearance and Playback only                                                                                      | Other groups require individual edits                                                | Add bounded reset actions and show exactly what changes                                             | Windows, browser, mobile, API, docs         | Preference persistence and preservation tests                         | Scoped defaults and confirmed rule clearing implemented.                               |
| Safe local automation parity                                                                                           | PR, brief §17          | 138 authenticated loopback operations and compatible protocol 1                                                   | Core operations available across CLI, MCP and HTTP                                   | Inventory additions, retain same validators, leave OS prompts and credentials with the user         | CLI, MCP, HTTP, docs                        | Real local clients and authorization tests                            | Real source CLI and MCP exercised.                                                     |
| Native and source platform support                                                                                     | Brief §§18,28–30       | Windows EXE/MSIX, macOS and Linux source guides and CI                                                            | Windows installed app works. Other systems use source setup                          | Check source path/import/export on available hosts, define signing/notarization work                | Windows, macOS, Linux, docs, website        | Hosted tests, real available platforms, installed Windows             | Physical Mac and phones pending                                                        |
| Desktop zoom, captions and navigation, included books, labels and docs                                                 | PR, brief §§19,28–30   | Responsive shell, trusted update, optional books and notices; clipped select labels at 80%; guide omissions       | Most works across screens; some options and guides are hard to read                  | Fix clipping and stale docs, validate installed bundle and direct links                             | Windows, browser, mobile, docs, website     | Exact package, resize, focus, release-gated copy                      | Home link and release copy implemented. Installed check pending.                       |
| Human-like offline voices, attribution, quality comparisons and catalog UX                                             | Brief §§20–24          | Kokoro, two Piper voices, optional Chatterbox, engine controls, comparison text, provider grades                  | Working offline presets; thin accent coverage and no favorites or blind quality data | Compare cleared candidates, distinguish listening scores from provider grades, review source rights | Windows, browser, mobile, export, API, docs | Pinned SHA-256, offline model run, blinded panel, export              | John and Cori approved for private evaluation                                          |
| Commercial feature parity and backlog                                                                                  | Brief §§25–27          | Existing sentence takes, styles, cleanup, bookmarks, repeat, M4B and author controls                              | Many building blocks are present                                                     | Compare official paid workflows, choose compatible editing, listening and production improvements   | All applicable surfaces                     | Source-backed market matrix and workflow tests                        | Evaluated. See the voice and feature review.                                           |
| Interactive first-launch tutorial                                                                                      | Additional brief §1    | Missing                                                                                                           | New users must discover controls without guidance                                    | Persist skip/finish and offer responsive, keyboard-accessible replay with real destinations         | Windows, browser, mobile                    | Fresh/resumed/restarted browser and installed app                     | Implemented and verified in desktop and emulated mobile browsers.                      |
| Help & Tutorials with real visuals and feature links                                                                   | Additional brief §§2,4 | Wiki and scattered guidance                                                                                       | Explanations require leaving the app                                                 | Package offline articles with synonyms, links, live in-app annotations, and coverage checks         | Windows, browser, mobile, docs              | Content validation, fresh screen capture, help query E2E              | Implemented with live annotated controls and accessibility checks.                     |
| Global local search and direct navigation                                                                              | Additional brief §§3–4 | Library and per-document search only                                                                              | General discovery needs multiple screens                                             | Search bounded local data, group results, link to exact items, support keyboard and mobile          | Windows, browser, mobile, API               | Relevance, index updates, large libraries, keyboard and accessibility | Implemented with local index and large-library measurements.                           |
| Security, coverage, installed acceptance and long-session performance                                                  | Brief §§28–39          | Baseline CI green; recorded evidence varies by workflow                                                           | Changes need exact candidate verification                                            | Full combined gates, real engines and installer, representative long-run measurements               | All applicable surfaces                     | Coverage contract, Sonar, CodeQL, browser, installed Windows          | Final revision pending                                                                 |

## Architecture used by the work

- The importer and segmenter own the immutable source text, sections and stored sentence indexes. Delivery analysis adds attribution metadata. The styling store combines it with saved choices and produces plans used by playback and export.
- Cast voices, aliases and overrides are separate from document content. Existing sentence plans already support mixed narration and quoted speech. Cache keys contain actual render inputs, which permits reuse for unaffected segments.
- Existing model storage verifies fixed sources and checksums. ONNX and eSpeak are already present. Optional packages remain separate from the desktop installer.
- The LAN policy and native automation catalog use explicit routes. Source, desktop and paired clients share the production React UI. The file and microphone permission boundaries stay with the app.
- Recalen was consulted as a read-only reference for stable tutorial step identifiers, one progress owner, and accessible progression. TTSNative uses its own route and dialog architecture.

## Issue #116

The regression corpus covers all 38 requested and optional verbs in present and past tense.
That includes tags such as **murmurs**, **replies**, **yells**, **demands**, **chuckles**, and
**questions**. The baseline already passed all 76 isolated vocabulary controls. The change
handles inflections, multiword cues, clear action-anchored dialogue, several speakers in one
sentence, aliases, and tricky punctuation. [Issue #116](https://github.com/carsonmcrae/ttsnative/issues/116)

| 30 independently held-out scenes, 47 expected quote spans |  Baseline 83ca592 | PR working revision |
| --------------------------------------------------------- | ----------------: | ------------------: |
| Correct named spans                                       |          25 of 37 |            32 of 37 |
| Incorrect assignments                                     |                 5 |                   0 |
| Precision                                                 |             83.3% |              100.0% |
| Recall of named speakers                                  |             67.6% |               86.5% |
| Intentional unknowns left unassigned                      |           7 of 10 |            10 of 10 |
| Unresolved including missed spans                         |          17 of 47 |            15 of 47 |
| Missed and extra quote spans                              | 3 missed, 4 extra |   0 missed, 4 extra |
| Source-word and sentence-index mismatches                 |                 0 |                   0 |

The fixture SHA-256 is `52341d876228578c57ec4c765afa8fe1d6f733ee11330baa29427308e3eca700`.
Five named passages remain unresolved, especially pronouns without a dependable local cue and
unattributed lines. Four quoted labels or titles were detected as speech, with no speaker
assigned. Precision and recall here describe the original sample. The parser uses a conservative
English grammar and a vocabulary that users can extend. A manual correction takes precedence.
When one sentence contains several speakers, automatic synthesis can use separate voices for
each quote. A manual Cast Review override applies to the sentence's dialogue. Undo and redo
retain up to 50 corrections within the review session. [Held-out fixture](../../../tests/fixtures/dialogue-held-out.json) · [Scorer](../../../tests/perf/dialogue_benchmark.py) · [Regression corpus](../../../apps/server/tests/test_fiction_dialogue.py)

### Original author demonstration

1. Import [The Salt Lantern](../../../tests/fixtures/documents/the-salt-lantern.md). The two
   characters appear automatically. Assign Emma to Sera, George to Oren, and keep Heart for
   narration.
2. Add `the lantern keeper` under Sera. Cast Review shows Sera for “Keep it dark,” and detects
   both speakers in “Not yet,” Oren says, and Sera replies, “I can hear it turning.”
3. Find “The gate is listening” under **Needs assignment** and assign Oren. Save the cast and
   apply it to a second book. A line attributed only to the lantern keeper now uses Sera's voice.
4. Preview the voice transition and export the audiobook. The production-style local run
   preserved 17 segments and produced a 263,756-byte WAV preview, a 54.97-second MP3, and a
   54.97-second M4B. FFprobe verified the M4B chapter names **The Salt Lantern**, **The Lower
   Lock**, and **Across the Sill**. A separate deterministic playback and MP3 regression
   verifies per-quote routing and checks that unrelated sentences keep their audio cache keys.
5. Select a word and choose **Fix pronunciation** to compare the original with a typed
   respelling. The optional six-second recording is a listening reference. Bring library-wide
   rules to another installation using the versioned dictionary. Existing rules win on import.

A real named CLI call found the original manuscript in global search. The MCP subprocess
negotiated protocol 2025-06-18, exposed 41 read-only operations, and returned its Cast Review.
Confirmed resets and dictionary clearing were absent from that read-only catalog. These
observations came from a source installation with the existing local models and FFmpeg.

## Acceptance and remaining scope

- Real Tesseract recovered a raster page from a 23-page mixed PDF. The reviewed ranges saved in
  source order and retained the edited text. Complex scanned layouts can interleave columns and
  captions. Review edits belong to the current session.
- Offline Help and first launch passed desktop Chromium and emulated mobile Chrome and Safari
  tests. The guides highlight 12 real controls. The scenario searched Help for “dialogue tags”
  and found both an imported Bella's Story and the Bella voice in global search.
- A six-minute live source run used Kokoro narration and bundled music and advanced to sentence 97 of
  a 520-sentence document. Chromium reported no page errors. Renderer memory rose from 123 MB to
  198 MB, then fell to 194 MB after one minute paused. The last five minutes grew at 6.4 MB per
  minute. This observes a short session and leaves longer-session retention unverified.
- For 500 synthetic books with 100,000 segments, the search benchmark reported 41.1 ms for a
  rare result set and 144.6 ms for a common one. Search uses bounded queries and direct links.
  Character results include saved, alias, and reviewed identities. Literal text hits are
  available for characters without a saved or reviewed identity.
- Exports has 10 history entries per page and keeps the active queue visible. Search matches
  title, file name, format, and status. Resume appears for paused, interrupted, and failed jobs.
  Batch export allows one running and nine waiting jobs, with optional settings for each book.
- Normal settings resets preview the selected group and preserve user documents and recordings.
  Connection removal uses the dedicated Phones & tablets, Audiobookshelf and Speech API
  panels. Clearing global pronunciation rules and dialogue tags requires separate confirmation.
- Windows file associations still use the existing same-instance handoff. Rapid simultaneous
  opens can replace a pending file. Android trusted-HTTPS sharing and physical iOS use require
  device acceptance. macOS and Linux offer source setup. Native macOS packaging, signing, and
  notarization need their own release process.
- Browser extension, full audio editing, cloud sync, podcasts, and automated
  recording-to-pronunciation remain separate proposals. Portable rules and a private recording
  provide a way to correct a word with the current engines. [Voice and feature review](voices-and-feature-review.md)

## Draft reply to issue #116

Thank you for explaining how present-tense tags and action-anchored speech show up in your
manuscripts. Your examples made it clear why a small set of attribution verbs creates so much
manual work for a full audiobook.

PR #125 covers the present and past forms you listed, including “murmurs,” “demands,” and “growls.”
We also worked on cases where a tag follows punctuation, two characters speak in the same sentence,
or a title refers to someone who already has a voice. Cast Review shows the surrounding text and
leaves uncertain passages for you to review. You can correct the suggested speaker, teach custom
tags, and save aliases with the voices for your next book.

The work is in PR #125 and has yet to ship. A line with no clear cue can still need a manual
assignment. Once the update is available, we'd welcome feedback on how it works with your
writing. A short invented example is enough if something still comes through wrong.

## Owner decisions

- Score the existing blind voice panel before approving another model download. A pinned
  voluntarily licensed Piper checkpoint would reuse the installed runtime. Kitten Mini needs a
  separate engine and voice-provenance evaluation. Release distribution requires verified model
  and voice-identity permission. [Voice candidates](voices-and-feature-review.md)
- Choose whether to schedule physical-device acceptance and separate native macOS packaging.
  Signing and notarization require credentials and a Mac environment. Source setup remains
  available with the established prerequisites.
- Approve posting the draft issue reply, merging, and any subsequent release separately.

The PR description will carry the final revision and the exact-head CI, SonarQube, and installer
evidence. This record includes earlier source and model investigations with their test context.
