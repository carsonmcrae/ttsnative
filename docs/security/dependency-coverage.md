# Dependency and release coverage

`npm run security` queries the production npm dependency graph, the server, Chatterbox and Android
Play locks, the Android application plugin, the Voice Designer and Kokoro CUDA manifests, and native runtime pins.
CI preserves the target markers and package scopes in a downloadable JSON report. The release
freshly audits the locked and optional inventories before assembling the public assets. The audit
reads the npm and Python locks without installing their dependencies.

The audit checks the npm lock against the workspace manifests and verifies the resolved graph.
Python exports require an up-to-date lock. The optional Voice Designer inventory checks that package
versions match the artifacts the installer uses. npm is queried online even if a local preference
requests offline operation. Missing inventory, malformed responses and advisory feed failures exit
with an error. When an evidence file is requested, it starts as `incomplete` and becomes
`complete` only after all queries return validated results.

## Android Play

The [Play lock](../../apps/mobile/android-play/gradle.lockfile) records every resolved release
compile and runtime package version. A library can resolve to different versions on each classpath.
The audit submits each version to OSV under its Maven group and artifact and includes the Android
Gradle plugin itself. An advisory in this scope fails the gate. Build tools pulled in by the plugin
are outside those application classpaths.

When updating the [Play build](../../apps/mobile/android-play/build.gradle), run
`gradle -p apps/mobile/android-play resolvePlayLibraries --write-locks`. Review the diff, including
transitive packages, [licences](license-inventory.md#android-play) and merged permissions. Then run
`gradle -p apps/mobile/android-play resolvePlayLibraries` without the write flag to verify strict
resolution and `npm run security` to check advisories. The mobile workflow builds the release bundle.
The offline Android previews and the iPhone package retain separate platform-only dependency checks.

## Component coverage

| Component                         | Coverage and platform                                                                                                                                                                                                                               | Cadence                                                                             | Publication requirement                                                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| npm production runtime            | Registry advisory query over the application production graph                                                                                                                                                                                       | Dependency CI on changes and final release verification                             | Successful query with no high or critical finding                                                                                 |
| npm development and build tools   | Full npm registry advisory query, including the dev graph                                                                                                                                                                                           | Weekly security job                                                                 | Findings reported for triage. The ordinary production gate still runs before publication.                                         |
| Server Python                     | Frozen dependency export with platform markers. Matches all pinned target variants in the lock through one OSV batch.                                                                                                                               | Dependency CI and final release verification                                        | Successful audit with no package advisory in the gated graph                                                                      |
| Chatterbox CPU and CUDA           | Separate frozen extra exports, retaining markers and actual PyTorch wheel version labels. Advisory queries use the corresponding upstream base version for local builds.                                                                            | Dependency CI and final release verification                                        | Successful audit with no package advisory in either gated graph. Separate SBOMs identify the extras.                              |
| Voice Designer                    | Windows x64 optional CUDA pack. Audit the full runtime manifest, including the files used during offline package builds. Record the model pins and package hashes in the SBOM.                                                                      | Dependency CI and final release verification                                        | Inventory and advisory query must complete. Findings remain visible for maintainer triage and [tracking](dependency-tracking.md). |
| Kokoro CUDA                       | Windows x64 optional GPU accelerator. Query the exact supplemental ONNX Runtime and NVIDIA wheel pins by PyPI name and version. The CPU path uses the server lock.                                                                                  | Dependency CI and final release verification                                        | Inventory and query must complete. Review vendor notices separately where the PyPI advisory index has no corresponding record.    |
| Piper and Local Assistant         | The CPU engines and Local Assistant client use the server lock. Host-installed Ollama and its bundled llama.cpp have host-specific versions.                                                                                                        | Dependency CI for the lock. Triage the actual external version during host support. | Server graph policy applies. External installs have their own update and advisory path.                                           |
| Dictation and native runtimes     | Advisory inventory for the pinned interpreter, bootstrap, accelerated runtime and native utility versions. Availability and version coverage depend on the source.                                                                                  | Dependency CI and final release verification                                        | Inventory and required queries must complete. Report version matches and unscoped candidates separately for review.               |
| Desktop Rust                      | Locked Windows x64 dependency graph under `cargo-deny`. Scorecard also examines the repository lockfile, including paths outside that target.                                                                                                       | Desktop CI and repository Scorecard schedule                                        | Windows desktop policy must pass. Qualify native Linux/BSD separately before changing distribution.                               |
| Direct and Store packaged runtime | Compare installed Direct runtime files, and Store package runtime entries, with the expected staged bytes and frozen requirements. Verify Windows binary signatures, hashes and candidate provenance through the existing candidate promotion flow. | Windows candidate preparation and release promotion                                 | Matching reconciliation receipts and expected attestations are required before publication.                                       |

The advisory report distinguishes package and runtime scopes. An advisory source match establishes
an input to triage. Feature exposure, upstream distribution tooling and operating-system servicing
still require review. A native component with a pinned hash can be verified even when its advisory
coverage is incomplete. [Tracked risks](dependency-tracking.md)

The independent release inventories describe the production web and Python server, Chatterbox
CPU and CUDA, Voice Designer Windows x64 and the Windows Rust shell. Optional engine SBOMs describe
what the app installs when the engine is selected. The Windows receipts describe the packaged
runtime. Reconcile changes to both records when adding a separate package manifest. An engine that
uses the server environment inherits the server audit. A separate installer or pin catalog needs
explicit inventory registration and its own advisory scope. The audit checks new installer choices
and server engine registrations. Model files stay under the existing pinned origin, size and
checksum controls. The CRT and OpenMP versions come from the package receipts. The installer
obtains evergreen WebView2 through Microsoft's bootstrapper. Chatterbox's Python patch release is
selected at installation. These versions require installed or package evidence for version-specific triage.

## Optional engine trust boundaries

Voice Designer admits the two pinned Qwen model layouts. The installer verifies the downloads'
origins and hashes against the manifests. Before a new worker loads a model, the host rejects
unexpected entries or linked paths and rehashes the selected model. The worker selects the fixed
Voice Design or Base model from its private runtime. The outer model loader explicitly requests
local safetensors and disables remote code. The processor and nested tokenizer use fixed local
directories under the same verified layout and the worker-wide Hugging Face offline settings.
The pinned configuration and file list admit no additional checkpoint formats or shards. Setup,
repair and reuse verify the admitted artifacts, and a restarted worker takes the cold-load path.
A saved or fitted reference supplies audio and a transcript. Reference data and voice prompts cannot
select weights, directories or model configuration.

The worker sets offline library options and controls the cache environment it inherits.
An offline inference test also disabled Python socket connections in the test process. Production
relies on the verified loader path and library settings. Windows network isolation would require
an operating system policy independent of those settings.

The app-owned runtime directories, shipping code, source manifests and package installation are
trusted. An actor with write access to this installation can replace code or change files between
verification and opening them. The supported app inputs have no write path to that model tree.
The verified loader path limits the effect of the Accelerate issue.
Accelerate remains at the pinned affected version. General checkpoint loading stays outside the
reviewed path.

A stale Voice Designer revision or a Chatterbox environment recorded under a different lock is
inactive in a current build. Voice Designer stages a new pack before activating it. Chatterbox
blocks normal worker calls during a frozen sync and records the new fingerprint only after a
verified load. Voice Designer accepts earlier fingerprints of the exact current pins with either
LF or CRLF line endings. An interrupted or failed update can be retried through Settings. These checks
cover older runtime records restored under the current executable, including legacy records with
no fingerprint. An older executable still applies its own policy. Saved voices are stored
separately. Avoid deleting shared uv caches. A future cleanup control could limit itself to
inactive app-owned downloads and require an explicit user action.

## Windows acceptance

Active Development owns publication acceptance for the signed Direct installer and the
Store-certified package. Source qualification is supporting evidence. Acceptance requires
results from the installed packages on both channels.

1. Exercise clean installation and an upgrade from published 2.5.0 on both channels.
   Verify the installed CPython 3.12.16 and uv 0.13.8 versions.
2. Run the document-import security regression checks against the installed server, including
   ordinary DOCX and EPUB imports, bounded bzip2 and LZMA cases, and recovery after archive
   limit errors.
3. Exercise installation and upgrades with pre-existing Chatterbox CPU, Chatterbox CUDA and
   Voice Designer environments. Read the active workers' interpreter and PyTorch versions.
   Verify narration and a saved voice on each installed engine.
4. Interrupt repair or start it offline with an older download cached. Try the current build with
   an older restored runtime record. Check that the stale worker does not start, retry with
   approved artifacts, and verify installed versions, saved voices and shared cache retention.
5. Require both reconciliation receipts for promotion. Verify that they bind the certified
   package hashes, protected candidate tag, exact source commit, and build attestations.
   Verify the Store-installed files and signing footprint.
6. Run integrated advisory audits and complete the full release validation.

See [Windows release security history](release-security-history.md) for preserved installer
provenance, historical exposure and rollback policy.

Windows acceptance can proceed with a maintainer-reviewed risk record for Rust lock entries
that build evidence shows are absent from the delivered binaries. Alert #28 remains a separate
default-branch check and stays open until a successful integrated scan resolves its findings.

## Release and repository decisions

- **Branch freshness.** Requiring an up-to-date branch makes required CI cover the exact base the
  maintainer will merge into. It also sends a working branch back through CI after `main` advances.
  Consider it when the integration queue can absorb those reruns. Existing status checks still
  apply. Repository rule changes require maintainer approval.
- **Immutable GitHub releases.** Finalize the signed Direct installer, updater files, videos, source
  and SBOM assets, provenance and checksums in the draft first. Store certification is a separate
  Partner Center action. The current release workflow checks every remote asset name and digest
  before publishing the draft. Keep late assets out of the published release and issue a new version
  when an already-published binary needs replacing. GitHub's release attestation binds the tag,
  commit and assets. Build attestations still establish where the artifacts were produced.
  [Immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases)
- **Attached provenance.** A downloadable attestation bundle can make offline downstream verification
  easier. Verify a candidate bundle against the exact final asset and the trusted root before
  attaching it to the draft. Include the attached bundle in the authenticated asset inventory.
  Scorecard looks for SLSA provenance assets ending in `.intoto.jsonl` across the last five releases.
  Its recognition check uses the filename. A verifier also checks the signed payload, digest and
  identity. [GitHub attestations](https://cli.github.com/manual/gh_attestation_verify) · [Scorecard signed releases](https://github.com/ossf/scorecard/blob/main/docs/checks.md#signed-releases)
- **OpenSSF badges.** Silver needs governance and continuity, dependency monitoring, security
  assurance, signed releases and 80% statement coverage, among its published criteria. Silver
  calls for continuity of critical access and recommends a bus factor of two. Gold requires
  that bus factor, two unassociated significant contributors, independent review of at least half
  of proposed modifications before release, 2FA, reproducible builds, at least 90% statement and 80%
  branch coverage, and a security review. Use the official checklist for the full criteria.
  [Silver and Gold criteria](https://github.com/ossf/best-practices-badge/blob/main/docs/other.md)
- **Independent review.** Prioritize package-origin, updater, release and trust-boundary changes for
  review by a trusted external collaborator when one is available. The maintainer can merge after
  approval. Document reviewer criteria and continuity before requiring approvals that the project
  cannot reliably staff.
