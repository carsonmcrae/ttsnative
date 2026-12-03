# Windows release security history and rollback policy

This record covers project-published Windows installers, the security status of their bundled
runtime, and the conditions for retaining or using an old build. Consult [Data safety](../guides/data-safety.md)
for practical recovery steps and [Dependency tracking](dependency-tracking.md) for the component-level review.

## Published releases reviewed December 3, 2026

GitHub's release metadata listed direct installers for 2.1.0 through 2.5.0. For each version, the
SHA-256 of a retained installer matched the published asset digest, and the downloaded runtime
manifest matched its own published digest. All five manifests identify bundled Windows x64 CPython
**3.12.14** and uv **0.13.4**. Each tag's document importer delegates DOCX and EPUB archive reads to
Python's `zipfile`. CPython first fixed the known ZIP decompression issue in **3.12.15**. None of these
installers provides the interpreter fix, so switching among them is unsuitable as a security remedy.
[Python security release](https://www.python.org/downloads/release/python-31215/) · [Preserved direct-release evidence](../readiness/2.5.0/acceptance.md)

| Published release                                                                                                                            | Windows status at review                                                                                                                                                                      | Optional runtime pinned by the source or matching release manifest                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [2.5.0](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.5.0)                                                                        | Current published direct baseline. Prioritize a qualified interpreter update.                                                                                                                 | Chatterbox uses PyTorch and TorchAudio 2.11.0. Voice Designer separately pins CPython 3.11.16, PyTorch 2.11.0+cu126, Accelerate 1.12.0, Transformers 4.57.3, and Pillow 12.3.0. |
| [2.4.0](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.4.0)                                                                        | Historical direct build. It was a source for tested recovery and upgrades.                                                                                                                    | Chatterbox uses PyTorch and TorchAudio 2.11.0. Its published worker lock digest matches 2.5.0.                                                                                  |
| [2.3.0](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.3.0)                                                                        | Historical direct build. The [post-publication record](../readiness/2.3.0/post-publication.md) separately verifies the unsigned Store submission.                                             | Chatterbox uses PyTorch and TorchAudio 2.11.0. Its published worker lock digest matches 2.5.0.                                                                                  |
| [2.2.0](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.2.0)                                                                        | Historical direct build. It was a source for tested recovery and upgrades.                                                                                                                    | Chatterbox uses PyTorch and TorchAudio 2.11.0. The published worker lock differs from the current direct baseline.                                                              |
| [2.1.0](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.1.0)                                                                        | Historical direct build. The silent installer can replace a newer binary, so use a disposable profile and a matching recovery copy.                                                           | Chatterbox uses PyTorch and TorchAudio 2.11.0. The published worker lock differs from both 2.2.0 and the current direct baseline.                                               |
| [2.0.0](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.0.0), [1.0.0](https://github.com/carsonmcrae/ttsnative/releases/tag/v1.0.0) | Historical source releases. GitHub metadata lists source or web distribution for 2.0.0 and a tag-only release for 1.0.0. Interpreter exposure depends on the environment that ran the source. | The 2.0.0 tag pins Chatterbox PyTorch and TorchAudio 2.6.0. The 1.0.0 tag predates that worker project.                                                                         |

The optional packages are installed on demand. Their pins describe a clean install from those
releases. An existing machine's optional runtime may have been installed or upgraded at a different
time. Assess that environment separately. The reviewed PyTorch issue concerns its TorchScript API,
which the Chatterbox worker's reviewed inference path did not call. That limited reachability
finding does not establish that every optional dependency or use is secure.
[Worker audit and reachability](supply-chain.md#triage-2026-10-19) · [PyTorch advisory](https://github.com/advisories/GHSA-rrmf-rvhw-rf47)

GitHub also lists Store submission assets for 2.2.0 and 2.3.0. Treat submission artifacts and Store
delivery as separate evidence. For a Store version, confirm its package identity, signed package
content, and installed interpreter before making a claim about what users received. The
[2.5.0 qualification](../readiness/2.5.0/acceptance.md) records the exact candidate's Windows packages.
A candidate or shared-branch fix becomes available to users only after the relevant channel
publishes and verifies the corrected artifact.

## Support and retention decisions

- **Supported.** Recommend the current qualified published build for normal use. Record the channel,
  exact artifact and runtime, acceptance evidence, and any outstanding security condition. Treat a
  reachable issue without an effective mitigation as a reason to prioritize a new build and to
  reconsider ordinary-use guidance.
- **Historical.** Retain the original release for provenance, reproducible migration trials, and
  exceptional recovery. Make the version, support status, known exposure, and intended recovery
  limits clear before offering its installer. Prefer the same version or a newer qualified version
  for ordinary repair.
- **Withdrawn.** The maintainer may withdraw normal availability when evidence identifies a serious
  reachable issue with no adequate mitigation, compromised provenance, or a comparably serious
  safety defect. Keep a controlled archive of the original bytes and evidence when lawful. Record the
  reason, affected channel and versions, withdrawal date, supported replacement, and retained evidence.
  Preserve the historical release identity.

For each retained artifact, preserve the version and channel, release URL and source commit, byte
length, original SHA-256 and detached signature or Store identity proof, runtime manifest, and
available SBOM, attestations, and recovery evidence. Hold executable bytes apart from recordings,
libraries, credentials, and real user data. Verify a recovered copy against the original checksum
and applicable signature before executing it. A valid signature authenticates the original bytes.
Earlier signed installers can still contain known vulnerabilities. Publish changed binaries under a new version with
their own evidence. A version-specific retention, notice, removal, tag, updater, or channel change
requires the maintainer's explicit decision. See [Release process](../guides/release-process.md).

The maintainer owns the historical security record. The installer retention and rollback workstream
uses it for version-specific warnings before installation, rollback, and update deferral.

## Before a rollback or temporary deferral

1. Name the exact target release and channel. Explain its support status and known exposure before
   the download or install. State when a fix will be checked again and point to a qualified
   replacement once it is published. For the affected Windows builds above, avoid opening untrusted
   DOCX and EPUB files or accepting them from paired clients while waiting for the interpreter
   update.
2. Stop the current app and preserve the entire library, including its database and associated files,
   voices, exports, and recovery material. Recover into a separate profile from a copy or verified
   checkpoint compatible with the older schema. Test that profile in isolation and preserve the
   current library and install path for recovery. An older binary can change or reject newer data.
3. Compare the optional runtime's installed interpreter, package pins and lock fingerprint against
   the target app's bundled worker and installer pins. Keep the existing environments intact and
   reinstall from the target's verified pins only into the separate recovery profile when required.
   Verify CPU or CUDA selection, supported driver, and successful use of appropriate test data before
   reusing an optional engine. Preserve voice profiles and recordings independently of engine repair.
4. Record any deferral with the maintainer's decision, exact version and channel, remaining risk,
   mitigations, and a dated review or explicit end condition. Recheck when a patched build qualifies,
   a new advisory changes the risk, or someone requests a rollback. Restore the supported build and
   validate recovery before returning to normal use.
