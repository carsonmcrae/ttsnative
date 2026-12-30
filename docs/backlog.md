# TTSNative backlog

This is the repository's list of known cleanup, unfinished work, verification gaps, and deferred
proposals. Each item links to its evidence or design. Use the linked release records for evidence
about a specific build. Track newly confirmed defects in GitHub Issues and link them here when they
affect a backlog item.

Reviewed on 2026-12-03 against the shared development branch and the published 2.5.0 acceptance
record. GitHub reported no open repository issues during the review.

## Known gaps and cleanup

- **Dependency workarounds.** Revisit the ESLint accessibility and TypeScript peer overrides and the
  worker's Perth `pkg_resources` shim when upstream changes
  make that possible. On 2026-12-03, the JSX accessibility
  plugin's ESLint 10 pull request was still open and `openapi-typescript` 7.13.0 still declared
  TypeScript 5 as its peer. For the Linux-only glib exception, qualify Tauri 2.13.0 and check all
  resolved glib paths after its cooldown ends on 2026-12-12.
  [Supply chain](security/supply-chain.md) · [ESLint 10 support](https://github.com/jsx-eslint/eslint-plugin-jsx-a11y/pull/1081) · [OpenAPI TypeScript peer](https://github.com/openapi-ts/openapi-typescript/blob/openapi-typescript%407.13.0/packages/openapi-typescript/package.json) · [Dependabot settings](../.github/dependabot.yml) · [Worker compatibility](../apps/chatterbox-worker/src/ltts_chatterbox_worker/compat.py) · [Tauri 2.13.0](https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.0)
- **Scorecard dependency follow-ups.** Revisit the D-Bus and Chrono paths when upstream changes.
  Voice Designer still needs a compatible upgrade for
  Accelerate, Transformers and Pillow. [Advisory assessment](security/supply-chain.md#scorecard-vulnerabilities-and-optional-runtimes)
- **Test coverage gaps.** Add worker unit coverage and real-model Chatterbox CI where runner
  resources allow. Extend native macOS and Linux coverage where current CI exercises only a subset.
  [Testing](guides/testing.md#what-the-coverage-numbers-mean) · [Dictation acceptance](guides/dictation-acceptance.md)
- **Help recordings.** Update the remaining demonstrations that show the earlier app shell. Simple
  TTS and Voice Designer currently have text guidance. [Acceptance record](readiness/post-2.4/acceptance.md)

## Verification still needed

- **Store data removal in Windows S mode.** Use a Store-signed build in a disposable Windows
  environment with S-mode policy enforced. Verify confirmation, shutdown, deletion from the package's
  effective Local and Roaming data locations, the locked-file warning and retry, and survival of an
  external sentinel across a reparse boundary. Ordinary Windows evidence is recorded below. No
  configured S-mode guest was available on 2026-12-03.
  [Windows distribution](guides/windows-distribution.md#open-questions) · [Microsoft's S-mode test policy](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-test-windows-s)
- **Installed Windows Open With.** Exercise shell registration, startup and rapid forwarded
  file opens on a disposable Windows installation built from the shared branch. Include recovery
  from a missing file and preservation of a pre-existing synthetic library. The FIFO and recovery
  behavior have focused native and frontend coverage. The 2026-12-03 attempt found neither an exact
  installer artifact nor an eligible disposable Windows guest.
  [Installer smoke test](../scripts/desktop/smoke-test.mjs) · [Queue tests](../apps/desktop/src-tauri/src/open_document_queue.rs)
- **Store-channel preservation and networking.** Upgrade an officially acquired Store installation
  with a signed candidate. Verify restart, failure recovery, backup restore and reopened data. Check
  the Store app's LAN firewall prompt separately. The 2.5.0 direct-channel trials already cover
  historical upgrades, rollback and recovery, the public installer, and the signed updater.
  [Store trial](readiness/post-2.4/acceptance.md#data-preservation-and-packaging) · [Firewall question](guides/windows-distribution.md#open-questions) · [2.5.0 direct evidence](readiness/2.5.0/acceptance.md)
- **Real phones and native browsers.** Exercise trusted-HTTPS Android Share and the installed web
  app on physical phones, including offline cache and updates. Check paired reading and native Safari/iOS audio joins. The Windows WebKit
  runner lacks the Web Audio capabilities used by the seam test. Add native WebView2 zoom and
  screen-reader checks to the browser accessibility evidence.
  [Phone checklist](guides/lan-phone-checklist.md) · [Browser findings](research/pr-131-acceptance.md#browser-and-paired-transport-findings) · [Accessibility spot checks](readiness/post-2.4/acceptance.md#browser-accessibility-spot-checks)
- **Physical microphones.** Complete the offline device matrix for signed Windows desktop and
  localhost, macOS and Linux hosts, and supported on-device recognition on Android and iOS. The
  hosted macOS and Ubuntu checks use a reference recording. Physical microphones and additional
  architectures still need evidence. [Dictation acceptance](guides/dictation-acceptance.md)
- **GPU, optional voice packs, and slower hardware.** Qualify install, real synthesis, CPU fallback,
  removal, and preference preservation in the direct and Store packages. Test older NVIDIA devices
  and genuine low-core hardware playing while exporting. Linux Kokoro CUDA, AMD, Intel, and Apple
  accelerator candidates and experimental Chatterbox backends still need real-model qualification.
  Voice Designer needs a clean pack installation in both Windows channels and long-form listening.
  [Engine performance](guides/engine-performance.md) · [Hardware and package evidence](readiness/post-2.4/acceptance.md#hardware-qualification-limits)
- **Human audio review.** Judge the bundled music and effects by ear, including organic effects
  excluded from automatic suggestions, and review long-form voice quality and pronunciation.
  Consider vetted replacements for effects listeners judge unconvincing.
  [Music measurements](architecture/background-music.md) · [Sound effects review](research/sound-effects-report.md#remaining-blockers-and-readiness) · [Voice audition](readiness/2.4.0/voices-and-feature-review.md#private-voice-audition)
- **External interoperability.** Send and reopen an export on a real Audiobookshelf instance and
  verify file integrity, metadata, and failure handling. Verify the agent helper on physical
  FAT32/exFAT media. No self-contained Audiobookshelf runtime or running container
  endpoint was available on 2026-12-03. The available volumes were fixed NTFS, so physical
  FAT32/exFAT verification remains open.
  [2.2.0 evidence gaps](readiness/2.2.0/feature-matrix.md#evidence-gaps) · [Output compatibility](readiness/2.3.0/acceptance.md#output-compatibility-follow-up)
- **Long-session renderer memory.** Revisit during installed release acceptance if growth stays
  sustained without a plateau, memory runs out, playback degrades, or lower-memory machines
  struggle. The long-session ceiling and native allocation sources remain uncertain. The archived
  issue is closed and the performance guide contains the current investigation criteria.
  [Performance measurements](guides/performance.md#memory-in-long-listening-sessions) · [Historical issue #44](https://github.com/carsonmcrae/ttsnative/issues/44)
- **Search discovery.** Capture the next 28-day comparison after the website changes go live.
  Compare indexing and classified nonbranded entrance traffic, and record direct download counts
  separately from referrals. [Discovery baseline](guides/site-discoverability.md#december-3-2026-discovery-baseline)

## Deferred engineering and product proposals

- **Reader and narration controls.** Allow arbitrary sub-sentence voice and effect selection
  beyond the existing quote speaker correction. Evaluate a local model for ambiguous casting and
  review accessible focus masks, highlight palettes, line rulers, paragraph looping, finer pause
  controls, and adjustable margins. [Architecture decisions](architecture/decisions.md) · [Feature review](readiness/2.4.0/voices-and-feature-review.md)
- **Expressive word emphasis.** A 16-clip blind review with George and Heart yielded one tentative
  target match in ten modified clips. The review covered phoneme stress, waveform pitch and duration,
  and pitch and duration inside an experimental Kokoro graph. All clips received 4 or 5 out of 5
  for naturalness. The owner also found limited audible contrast in CosyVoice 3, identifying three
  of seven answered marked targets and one of three answered identical-sentence contrasts. Word
  emphasis remains deferred. A future supervised adaptation trial should compare matched ordinary
  and contrastive reads with clear voice rights and held-out blind listening.
  [Open-engine experiments](research/word-level-emphasis.md) · [Narration rules](wiki/Narration-Rules.md)
- **Pronunciation and voice quality.** Score the misaki blind listening pack with a second listener.
  Evaluate optional local recording-to-phoneme conversion and locale or character scopes. Matching a recorded
  word to a list of vowels isn't ready: comparing the speech features of the voice-cloning engine picked the
  right one of seven vowels for 22 of 28 clips of built-in voices, and the right one of two for 26 of 32
  words in cloned voices (2026-12-29). A wrong vowel offered as the answer is worse than a list to hear.
  Extend the vowel list beyond English. Research
  a validated local check for incomplete Studio takes and pronunciation or audio artifacts in
  regenerated speech, along with loudness and drift reporting for long output. Whisper-base.en is
  a possible benchmark if the Studio check proceeds. [2.2.0 decisions](readiness/2.2.0/decisions.md#future-work-kept) · [Voice library](research/voice-library.md#6-blind-listening-for-the-owner-not-yet-done) · [Voice quality](research/voice-quality.md#next-steps) · [Feature review](readiness/2.4.0/voices-and-feature-review.md)
- **Studio voice upgrades.** Evaluate multilingual voice cloning and a lighter CPU cloning engine.
  Explore comparing and updating a saved voice using later takes, and run a larger blind evaluation
  before expanding experimental fine-tuning or advertising more expressive questions and
  exclamations. Score the private Piper panel before adding any checkpoint. Obtain documented
  permission for voice identity and model distribution. [Engine comparison](research/open-source-evaluation.md) · [Studio audit](research/studio-voice-audit.md) · [Voice candidates](readiness/2.4.0/voices-and-feature-review.md#private-voice-audition)
- **Import and reading assistance.** Preserve the source when improving multi-column OCR,
  tables, footnote handling and automatic clutter detection. Consider unprotected KF8/AZW3 and
  subtitle formats and an offline dictionary with explicit opt-in for online lookup or translation.
  Formatting-preserving manuscript PDF export would need a dedicated writer beyond browser print.
  [Feature research](research/feature-suggestions.md) · [OCR review](readiness/2.4.0/pr-125-completion.md#acceptance-and-remaining-scope) · [Manuscript downloads](guides/manuscript-format-fidelity.md#manuscript-downloads)
- **Audio production.** Sound and music remain playback features. Proposed export work includes
  optional mixing with track licence handling, then separate decisions on speech-driven ducking,
  downloadable packs, more imported media formats, or waveform and multitrack editing. Consider a
  shared music/effects audio context if it has a measured benefit.
  [Music design](architecture/background-music.md#not-built-and-how-it-could-be) · [Effects guide](wiki/Sound-Effects.md) · [Import evidence](readiness/post-2.4/acceptance.md)
- **Easier trusted LAN HTTPS and paired dictation.** Design hostname resolution, issuance and
  renewal, and revocable per-device permission for bounded host transcription. Preserve pairing,
  origin checks and host-only installation. The current listener supports operator-provided TLS.
  Verify Android and iOS with the WAN disconnected before enabling managed host dictation.
  [LAN HTTPS research](research/lan-https.md) · [Dictation design](guides/dictation-acceptance.md#paired-microphone-transport)
- **Browser-local Kokoro on the website.** Keep the prototype deferred while the site uses free
  GitHub Pages hosting. A future review needs a feasible way to deliver the model within that
  hosting constraint, along with dependency and eSpeak notices, offline restart, and real phone
  evidence. [Kokoro evaluation](guides/site-discoverability.md#browser-local-kokoro-evaluation)
- **Desktop and packaging.** Native macOS packaging needs a Mac, signing, and notarization.
  Revisit direct Windows Authenticode and real-browser SmartScreen acceptance when a signing path is
  available. Older research also proposed winget, container packages, and idle model unloading.
  [Native packaging scope](readiness/2.4.0/pr-125-completion.md#owner-decisions) · [Direct Windows signing](guides/windows-distribution.md#signing-the-direct-download) · [Feature research](research/feature-suggestions.md)
- **Resource performance.** Evaluate adaptive power and cross-workload budgets for OCR, playback,
  and export on constrained hosts. Fresh narration can wait for the export's active model call.
  Revisit that delay if it is significant on lower-core hardware. Splitting synthesis more finely
  requires checking prosody and exported audio, and running models in parallel requires measuring
  CPU and memory contention. For dense Reader paragraphs, test range-based highlights against
  continuous selection, ignored text, accessibility, and browser fallback. For the full Library,
  any change to which cards mount must preserve keyboard navigation, drag-and-drop, bulk selection,
  and focus. Revisit release-note splitting with representative startup measurements.
  [Hardware limits](readiness/post-2.4/acceptance.md#hardware-qualification-limits) · [Performance measurements](guides/performance.md)
- **Optional integrations.** Explore system-wide selection reading, a browser extension, inline
  speech markup, Pocket TTS and externally hosted speech engines, and note export to Obsidian or
  Readwise. Direct Google Drive upload needs a separate OAuth flow. Cloud sync, local study aids
  and generated podcasts need their own privacy and resource design. Revisit bundled semantic
  passage and Help search if candidates improve on false suggestions in the local evaluation.
  [Feature research](research/feature-suggestions.md) · [Feature review](readiness/2.4.0/voices-and-feature-review.md) · [Manuscript acceptance](readiness/post-2.4/acceptance.md#feature-acceptance) · [Local assistant evaluation](research/local-assistant-evaluation.md#decision)
- **Additional security hardening.** Assess a macOS/Linux keyring for Audiobookshelf, sandboxed
  decoding for imported voice recordings, and fuzz coverage for sound-effect detection. Add a
  per-device budget for LAN sound analysis if observed use warrants it.
  [Security review](security/review-2.2.0.md#findings)

## Resolved in development

- **Native Windows data removal.** The app closes WebView2, stops the backend, and clears its two
  data folders in-process while holding the single-instance lock. A system dialog reports
  incomplete deletion. Nine native tests passed in each of the Store and direct configurations,
  including locked files, retries, replaced directories, junctions, and external sentinels. Three
  confirmation UI tests passed. On ordinary Windows, a Store-featured WebView2 build with a distinct
  app identity verified cancellation and successful removal of both synthetic data roots. With a
  file locked, the native warning appeared, the rest of the synthetic data was removed, and the
  external sentinel survived. The diagnostic harness verified the dialog title and process owner.
  [Fix](https://github.com/carsonmcrae/ttsnative/commit/e8d89d508bd5b04d343164222e1a8c0a1b7a4425) · [Native tests](../apps/desktop/src-tauri/src/erase_files_tests.rs) · [Confirmation tests](../apps/web/src/features/updates/store.test.tsx)
- **Chatterbox preview recovery.** After a failed preview, the next narration request restores the
  selected voice. The regression reproduced the stale preview voice with synthetic model state and
  checked that narration restored its original voice. The focused worker suite passed 63 tests.
  [Fix](https://github.com/carsonmcrae/ttsnative/commit/be1b9114fbfd1c6b07e84be2383a0e6e3b461879) · [Worker regression](../apps/server/tests/test_worker_conditioning.py)
- **Worker replies and forced shutdown.** The voice worker client skips malformed UTF-8 and
  non-object JSON on stdout, and keeps reading valid replies. It also waits up to five seconds for
  an unresponsive worker to exit after forced termination. Synthetic subprocess tests reproduced
  a reply timeout and premature return after termination. The fixed client preserved a valid
  Unicode reply and observed worker exit before returning. The 30 focused tests covered every
  statement and branch in the client. These regressions used synthetic workers.
  [Fix](https://github.com/carsonmcrae/ttsnative/commit/4b5ffaf6de71ae31e38aacdef447c21876f8de9d) · [Protocol tests](../apps/server/tests/test_engines_cli.py) · [Shutdown tests](../apps/server/tests/test_worker_client_edges.py)
- **Reader selection controls and app navigation.** The floating controls stay inside the visible
  Reader and clear of Search and the playback dock. They move beside the selection when room
  allows and scroll internally in short windows. Keyboard actions use the current selection even
  after rapid changes. The overlap reproduced at 390 × 600 before the fix. Chromium passed the
  regression and checks across five viewport sizes in light and dark, with enlarged text and emulated
  touch. Physical phone selection handles still need device verification.
  [Fix](https://github.com/carsonmcrae/ttsnative/commit/58a56217410e3f239316e8a310623034dddf6c7a) · [Playwright regression](../tests/e2e/ignored-text.spec.ts)
- **Windows file associations.** The desktop app queues up to 32 pending files and imports them in
  arrival order. Missing files leave later imports available, and excess selections get a recovery
  message. The loopback client initializes the existing Rustls provider before the first import.
  Seven focused Rust tests passed in both desktop configurations, alongside the Open With web
  coverage check. An isolated Windows WebView2 run verified cold start, single-instance forwarding,
  overlapping launches, exact imported text, and recovery from a missing file. Installed
  acceptance is tracked above. [Queue fix](https://github.com/carsonmcrae/ttsnative/commit/b87b1837497944de791f97e0a3265980b9184688) · [Loopback importer](../apps/desktop/src-tauri/src/open_document.rs) · [Open With tests](../apps/web/src/features/library/documentEntry.test.tsx)
- **Imported book metadata.** New FB2, zipped FB2, and legacy MOBI imports carry source author and
  language through the API and Library. An author edit or clear survives backup and restore.
  Reimport creates a separate document. Older records keep their saved author, with the source
  language empty. [Fix](https://github.com/carsonmcrae/ttsnative/commit/79670433fa8d44e85bf90f5077ca9a4d108d490f) · [Import tests](../apps/server/tests/test_book_formats.py) · [Restore tests](../apps/server/tests/test_portable_backup.py)
- **Expired dependency exceptions.** Removed the elapsed npm and uv exclusions. Package versions
  and hashes stayed fixed. Offline lock checks and the live production npm, server and worker audits
  passed with the reviewed worker advisory exception retained. [Fix](https://github.com/carsonmcrae/ttsnative/commit/ad7546f27240f13351bac298a157027f9df98552) · [Supply chain](security/supply-chain.md)
- **Scoped minimatch override.** Updated the TypeScript ESLint family to 8.73.0 and removed the
  override. All three affected minimatch copies stayed at 11.0.9. A clean install, ESLint, and
  a development-inclusive npm audit passed. [Fix](https://github.com/carsonmcrae/ttsnative/commit/d85e0e3dac3d996220c48303f95f0ee121dd5fd9) · [Supply chain](security/supply-chain.md)
- **Chatterbox adapter retry.** A failed partial adapter merge now restores the base weights
  before retrying or switching voices. Regression tests reproduced the partial merge and exercised
  all three recovery paths with synthetic weights. [Fix](https://github.com/carsonmcrae/ttsnative/commit/323f6b1225aca448344eb7d37c598456cd7fe403) · [Worker regression](../apps/server/tests/test_worker_adapters.py)

### Interoperability verified on 2026-12-03

- Two real Kokoro read-along exports passed W3C EPUBCheck 5.4.0. The synthetic fixtures covered
  a cover, Unicode text, multiple chapters and a minimal book. FFmpeg decoded all embedded MP3
  tracks. [Export workflow](wiki/Exporting-Audio.md)
- Thorium Desktop 3.5.1 opened the covered, two-chapter Kokoro export in a disposable Windows
  profile. Automated UI observations verified Media Overlay playback, the active sentence
  highlight, automatic advance into Chapter 2, and a jump back to Chapter 1 from the table of
  contents. Audio output was not assessed by listening.
  [Thorium release](https://github.com/edrlab/thorium-reader/releases/tag/v3.5.1) · [Export workflow](wiki/Exporting-Audio.md)
- Chromium completed a 29.1 MB synthetic `.ttsvoice` transfer through Voice Studio. Preview left
  the library unchanged, import required consent, and re-export preserved the conditioning and
  style bytes. Import re-normalized the reference WAV and preserved its sample rate and length.
  [Voice pack format](reference/ttsvoice-format.md)
- OpenAI Python SDK 3.63.0 listed models and streamed MP3 and WAV through the opt-in local speech
  API using verified Kokoro assets. Both files decoded to non-silent mono audio at 24 kHz. The
  endpoint declined requests before opt-in and rejected missing or revoked tokens.
  [Local Speech API](guides/local-speech-api.md)

## Maintainer decisions

- **Voice rights and branding.** Get the maintainer's and counsel's decisions on export marking,
  safeguards and consent for cloned speech, names and provenance of built-in Kokoro voices, and
  trademark and brand-licence wording. A narrator programme needs a reviewed agreement and written
  voice permission before distribution. [Legal decisions](legal/implementation-plan.md#waiting-for-a-decision) · [Narrator programme](legal/narrator-programme.md)
- **Private data and obsolete local work.** The historical decision register records proposed
  cleanup of voice derivatives, transcripts, branches and worktrees. Confirm what remains with the
  maintainer and get an approved manifest before taking action. [Original decisions](readiness/2.2.0/decisions.md#personal-data-and-local-cleanup)
