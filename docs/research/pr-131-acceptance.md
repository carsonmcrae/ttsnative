# PR #131 integration and acceptance

[PR #131](https://github.com/carsonmcrae/ttsnative/pull/131) uses `feat/writing-and-local-ai` as its canonical branch. Active Development owns integration, validation, and the development push. Quality Audit owns independent acceptance and records the device evidence. The draft stays open for acceptance. [PR #130](https://github.com/carsonmcrae/ttsnative/pull/130) precedes #131 in merge order.

## Integration ledger

The integration began at remote `09f396e923b7f87aeb4fda89c3614a5049dfa424`, local `7a04bf24ba4e9d1e0cc1ea888c3c8522f45a1f0a`, and audit `722188c`. The two worktrees had clean tracked files. The audit checkout retains its separate untracked outreach draft and demo media.

| Audit handoff                                         | Canonical commit | Feature and disposition                                                                                                               |
| ----------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `91b5db8`, `7e93d4a`, `d139e9f`, `269046f`            | `ad7e1a1`        | Writer workflows, dictation, custom pauses, reading-copy revisions, and focused tests. Integrated with the visual and source editors. |
| `c93a887`, `0d914f0`, `2376fd5`                       | `ad7e1a1`        | Release-gated writer article and screenshot, local assistant and comments, accessible editor status.                                  |
| `2c2bf8a`, `47adda0`, `56aaf75`, `086b6a0`, `7fef9b9` | `ad7e1a1`        | Release audio on reader close, full build ID, music preview teardown, and lint/format adjustments.                                    |
| `2c2d90d`, `77654b6`, `9e0a24f`                       | `ad7e1a1`        | Recovery regressions, accessible editor naming, and unambiguous memory trace columns.                                                 |
| `ee9e67e`                                             | `ad7e1a1`        | Offline Windows Whisper and structured, redacted recovery reports.                                                                    |
| `12e7b3a`                                             | `ccfb3eb`        | Exact runtime and model verification, transactional repair, and curated permission errors.                                            |
| `95c79b4`, `0a181d5`                                  | `781bba5`        | Caret regression adapted to the combined editors and error reports prefilled in the GitHub bug form.                                  |
| `d0d7d8c`                                             | `8b6ef8e`        | Microphone selection and input test. The selected input is included in device-preference backups.                                     |
| `7c7fad7`                                             | `7a04bf2`        | Opened input, permission and signal diagnostics, and editor shortcut.                                                                 |
| `a085d40`                                             | `770fc65`        | Shared macOS/Linux adapter for a host-provisioned, digest-pinned Whisper CLI. Preserves Windows setup and editor controls.            |
| `722188c`                                             | `bbd7f55`        | Platform acceptance guide and regression proving that paired devices cannot use host dictation endpoints.                             |

The canonical branch also carries the independent Markdown and poetry work (`640a6b4`, `c840627`), the app commands and update backups (`aee2001`), and the model evaluation (`03b590c`, `1d671a3`). [PR #132](https://github.com/carsonmcrae/ttsnative/pull/132) was reviewed through GitHub. No contributor patch was imported. The [Markdown report](markdown-128-verification.md) has the proposed acknowledgment.

## Acceptance register

The last completed Windows development build before the two platform handoffs was `7a04bf2`. Its `npm run check`, strict web and server coverage, and 13 focused browser tests passed. The broader preceding browser matrix passed 146 cases, with one WebKit audio case excluded. This evidence establishes the earlier baseline. Exact-head CI and follow-up certification are tracked below.

| Area                              | Owner                                | Prior evidence and current dependency                                                                                                                                                                                                   |
| --------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Library and import                | Active Development                   | Real Windows browser import and playback, including Tideglass poetry. Recheck on integrated head.                                                                                                                                       |
| Writing Desk                      | Active Development                   | Visual/source, recovery, revisions, and reading copies covered. Run the longer multichapter acceptance on the final app.                                                                                                                |
| Assistant and local providers     | Active Development                   | Typed confirmation, local privacy, model-free chat, and optional providers. Repeat real tool execution and API/MCP/CLI parity on the combined candidate.                                                                                |
| Dictation                         | Quality Audit                        | Real Windows Whisper on prerecorded input. The physical attempt returned “No speech was heard.” Repeat with the input diagnostics and a physical microphone. [Platform acceptance and LAN decisions](../guides/dictation-acceptance.md) |
| Reader and dialogue               | Quality Audit                        | Manual corrections, aliases, pauses, and Kokoro playback have automated evidence. Verify author-facing corrections and natural present-tense examples on the candidate.                                                                 |
| Voice Studio and optional engines | Quality Audit                        | Automated catalog and preview evidence. Record optional engine and Voice Designer evidence by actual model and hardware.                                                                                                                |
| Playback and sound                | Quality Audit                        | Reader close releases its audio source. The hour run recorded native renderer growth with stable JavaScript heap. Match Chromium, bare-page and installed WebView2 runs before attributing it.                                          |
| Exports                           | Active Development                   | Chromium export passed in the earlier matrix. Repeat exact-head browser export and installed export.                                                                                                                                    |
| Backup and recovery               | Active Development                   | Portable archival tests, device preferences, and pre-update backup path. Reopen a damaged-library recovery with a realistic combined writing fixture.                                                                                   |
| Paired devices                    | Quality Audit                        | Paired requests to host dictation are denied. Browser on-device recognition is conditional. Trusted LAN HTTPS and scoped audio access require a provisioning decision before dependable paired dictation can be claimed.                |
| Website and documentation         | Active Development                   | Keep the December 2, 2026, 4:30 p.m. Central writer article gated on publication. Match feature claims to the final supported platforms.                                                                                                |
| Windows installer and update      | Active Development and Quality Audit | Hosted diagnostic package, physical acceptance, and signed release-channel certification have distinct evidence requirements. Direct installer and Store/MSIX results are separate.                                                     |

The lightweight model research supports keeping [model-free app commands](local-assistant-evaluation.md). The existing optional writing providers stay independent of the Whisper runtime.

## Browser and paired transport findings

The Windows runner probe rendered nonzero offline audio samples in Chromium 159 and Firefox 159. Playwright WebKit 27.2 on the same machine exposed neither `AudioContext` nor `OfflineAudioContext`. The seam test now checks the runner’s actual capability before excluding it. Native Safari and physical iOS remain separate acceptance targets. [Playwright browser differences](https://playwright.dev/docs/browsers#webkit)

The owner kept managed paired dictation as a release gate. Dependable host dictation on a paired phone requires a browser-trusted hostname, local resolution to the host, a scoped certificate issuance and renewal mechanism, and revocable per-device audio permission. The current paired policy denies all host dictation endpoints. No certificate warning bypass is part of the design.

The proposed managed path uses a dedicated DNS hostname with scoped DNS-01 renewal and a supported local resolver. The host retains its key and serves the full certificate chain. The app must require HTTPS, pairing and host origin validation, and a separate audio grant that the owner can revoke per device. That grant must cover only capability status and bounded transcription. Shared inference limits, temporary audio deletion and remote-install denial remain required. Test expiry, revocation, interruption, rejected HTTP, and Android and iOS with WAN disconnected before counting this gate as passed.

## Evidence from the reconciled draft

Development commit `9ab6a9407e92cd5b36e6228284a83009f723ea57` passed 25 dictation and LAN tests with 100% measured dictation statement and branch coverage, 60 web tests plus type checking, and 41 dialogue, cast, pronunciation and poetry regressions. The dialogue suite includes all five patterns from the #116 retest and separate ambiguous fixtures. The automated assertions verify assignments and narrator text, without grading perceived voice quality.

The independent browser rehearsal used three original chapters and 713 words. It verified chapter order and deletion, Visual and Markdown, timestamps, autosave, compare and restore, recovery, Save and leave, all five downloads, and independent reading copies. The pre-update ZIP was verified, then restored into a disposable profile with an unreadable active database. The restored app reopened the current manuscript and revisions and preserved a reading copy's exact source, bookmark, and position. Device settings imported on the new origin. This author's ZIP was database-only, so file-backed archive coverage is assessed separately.

A second damaged-profile restore checked actual files. The verified ZIP contained the Tideglass source, an anchored comment, imported music and effects, a playable Kokoro WAV, and paused synthesis work. The fresh app returned identical source, media and export hashes, and the restored job resumed generating audio. The original archive stayed intact.

Native HTTP, MCP and CLI returned the same manuscript and used the same operation policies. A live loopback-only Ollama 0.40.19 and cached Qwen3 1.7B produced draft text, passed a registered app tool probe, and proposed a named manuscript. Storage stayed unchanged until explicit confirmation, after which one manuscript persisted and approval replay was rejected. The model-free rehearsal covered ambiguity, approved resume, voice search, navigation, destructive refusal and a speaker correction.

The [exact-branch Windows diagnostic workflow](https://github.com/carsonmcrae/ttsnative/actions/runs/46943322970) started at `9ab6a94`. Its test installer uses development hooks and is separate from both release signing and the Store candidate.
