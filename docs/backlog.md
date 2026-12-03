# TTSNative backlog

This is the repository's list of known cleanup, unfinished work, verification gaps, and deferred
proposals. Each item links to its evidence or design. Use the linked release records for evidence
about a specific build. Track newly confirmed defects in GitHub Issues and link them here when they
affect a backlog item.

Reviewed on 2026-12-03 against the shared development branch and the published 2.5.0 acceptance
record. GitHub reported no open repository issues during the review.

## Known gaps and cleanup

- **Windows file associations.** The native handoff still has one pending file slot. A second
  open can replace the first before the web app reads it. Preserve file order and test rapid opens
  against an installed Windows build. [Prior finding](readiness/2.4.0/pr-125-completion.md#acceptance-and-remaining-scope) · [Current handoff](../apps/desktop/src-tauri/src/open_document.rs)
- **Store data removal in Windows S mode.** Replace the `cmd.exe` cleanup path used by **Delete my
  data…** with a path that can run after the Store app exits in S mode. [Windows distribution](guides/windows-distribution.md#open-questions)
- **Imported book metadata.** FB2 and legacy MOBI extraction return the source author and
  language. The import path drops those values. Decide where to persist them and preserve any
  manually edited author. [Extraction model](../apps/server/src/ltts/documents/structures.py) · [FB2](../apps/server/src/ltts/documents/extract_fb2.py) · [MOBI](../apps/server/src/ltts/documents/extract_mobi.py)
- **Expired dependency exceptions.** Remove the elapsed cooldown exclusions for minimatch and
  `@isaacs/nonrecursive-glob-match` in npm, certifi and filelock in the server, and certifi, Pillow,
  virtualenv, filelock, setuptools and brotli in the worker. Verify that the reviewed patched
  versions remain locked. The scoped minimatch override has its own upstream exit condition.
  [npm config](../.npmrc) · [Server config](../apps/server/pyproject.toml) · [Worker config](../apps/chatterbox-worker/pyproject.toml) · [Supply chain](security/supply-chain.md)
- **Dependency workarounds.** Revisit the scoped minimatch override, the ESLint
  accessibility and TypeScript peer overrides, torch and torchaudio compatibility, the worker's
  transitive pre-commit chain and Perth `pkg_resources` shim, and the Linux-only glib exception
  when their upstream conditions change. [Supply chain](security/supply-chain.md) · [Dependabot settings](../.github/dependabot.yml) · [Worker compatibility](../apps/chatterbox-worker/src/ltts_chatterbox_worker/compat.py)
- **Test coverage gaps.** Add worker unit coverage and real-model Chatterbox CI where runner
  resources allow. Extend native macOS and Linux coverage where current CI exercises only a subset.
  [Testing](guides/testing.md#what-the-coverage-numbers-mean) · [Dictation acceptance](guides/dictation-acceptance.md)
- **Help recordings.** Update the remaining demonstrations that show the earlier app shell. Simple
  TTS and Voice Designer currently have text guidance. [Acceptance record](readiness/post-2.4/acceptance.md)
- **Reader selection controls and app navigation.** At 390 × 600, select a passage and scroll until
  the highlighted text is near the top of the Reader. The floating controls follow the selection but
  can cover the sticky Search bar. Keep the controls inside the visible Reader area when there is
  room, while preserving access to all selection actions. [Selection placement](../apps/web/src/features/reader/SentenceStyling.tsx)

## Verification still needed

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
- **External interoperability.** Verify a large `.ttsvoice` export/import round trip through the
  interface, check read-along EPUB with EPUBCheck and an independent Media Overlay reader, and
  send and reopen an export on a real Audiobookshelf instance. Exercise speech with an independent
  OpenAI-compatible client and verify the agent helper on physical FAT32/exFAT media.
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
- **Pronunciation and voice quality.** Score the misaki blind listening pack with a second listener.
  Evaluate optional local recording-to-phoneme conversion and locale or character scopes. Research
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
- **Browser-local Kokoro on the website.** The Edge prototype needs dependency and eSpeak notice
  review, pinned and verified assets, sustainable delivery, offline restart, and physical-phone
  checks. [Kokoro evaluation](guides/site-discoverability.md#browser-local-kokoro-evaluation)
- **Desktop and packaging.** Native macOS packaging needs a Mac, signing, and notarization.
  Revisit direct Windows Authenticode and real-browser SmartScreen acceptance when a signing path is
  available. Older research also proposed winget, container packages, and idle model unloading.
  [Native packaging scope](readiness/2.4.0/pr-125-completion.md#owner-decisions) · [Direct Windows signing](guides/windows-distribution.md#signing-the-direct-download) · [Feature research](research/feature-suggestions.md)
- **Resource performance.** Evaluate adaptive power and cross-workload budgets for OCR, playback,
  and export on constrained hosts. Revisit long-chapter rendering and release-note splitting with
  representative measurements before committing either prototype.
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

## Maintainer decisions

- **Voice rights and branding.** Get the maintainer's and counsel's decisions on export marking,
  safeguards and consent for cloned speech, names and provenance of built-in Kokoro voices, and
  trademark and brand-licence wording. A narrator programme needs a reviewed agreement and written
  voice permission before distribution. [Legal decisions](legal/implementation-plan.md#waiting-for-a-decision) · [Narrator programme](legal/narrator-programme.md)
- **Private data and obsolete local work.** The historical decision register records proposed
  cleanup of voice derivatives, transcripts, branches and worktrees. Confirm what remains with the
  maintainer and get an approved manifest before taking action. [Original decisions](readiness/2.2.0/decisions.md#personal-data-and-local-cleanup)
