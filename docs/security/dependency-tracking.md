# Dependency advisory tracking

Reviewed December 3, 2026. The TTSNative maintainer owns ongoing security maintenance, triage,
and release decisions. Active Development owns [packaged Windows acceptance](dependency-coverage.md#windows-acceptance).
Dates are in Central time. Reassess sooner when a relevant upstream fix becomes eligible, the
dependency graph or trust boundary changes, or a new platform is included in a release.

| Next review       | Accountable owner    | Work to qualify                                                                                                                     |
| ----------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| December 10, 2026 | TTSNative maintainer | Patched optional interpreters for Chatterbox CPU, Chatterbox CUDA, and Voice Designer, including CPython 3.11.18 where appropriate. |
| December 12, 2026 | TTSNative maintainer | Tauri and Chrono dependency changes after the applicable cooldown.                                                                  |
| December 17, 2026 | TTSNative maintainer | Qwen, Accelerate, Transformers, and upstream review of [Qwen PR #402](https://github.com/QwenLM/Qwen3-TTS/pull/402).                |
| January 4, 2027   | TTSNative maintainer | The zbus migration and the resolved lockfile and target-specific graphs.                                                            |

For each optional interpreter candidate, verify provenance, clean installation, upgrade of an
existing environment, saved-reference compatibility, CPU or CUDA inference as appropriate, and
rejection of restored stale runtimes. Record the installed version, reachable input paths,
remaining advisories, and release disposition. Library-level offline settings constrain the
inference libraries. Operating-system network isolation requires a separate system policy.

The maintainer follows upstream Qwen PR #402 through review. Keep downstream changes limited to
upstream feedback or a demonstrated technical issue. Shipping the locally modified wheel requires
separate maintainer approval.

[Scorecard alert #28](https://github.com/carsonmcrae/ttsnative/security/code-scanning/28) stays open
until a successful fresh scan of `main` verifies that its findings are resolved. Audits preserve
findings independently of their release disposition.

**Release rule.** Block on broken provenance or hash verification, a compromised runtime trust
boundary, and a successful upgrade that activates a disallowed runtime. An informational dependency
notice or a documented risk outside the verified Windows execution path can stay open with an owner
and a review date. Qualify native Linux/BSD desktop builds separately.

## January 1, 2027 security updates

The maintainer approved early qualification of the following security fixes only. The normal
14-day policy and disabled npm install scripts remain in place.

- [Dependabot #233](https://github.com/carsonmcrae/ttsnative/pull/233) updates
  `@isaacs/nonrecursive-glob-match` to 1.1.15. All three scoped ESLint overrides now use
  `minimatch` 11.0.33 with `brace-expansion` 5.1.6. These cover alerts 138–141 for
  [GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr),
  [GHSA-69rp-mmxg-f33g](https://github.com/advisories/GHSA-69rp-mmxg-f33g) and
  [GHSA-x3pc-7mcg-p4r2](https://github.com/advisories/GHSA-x3pc-7mcg-p4r2).
  The eligible OpenAPI Core 1.34.25 update brings in `js-yaml` 4.3.3 for
  [GHSA-2xrw-5p2q-h55j](https://github.com/advisories/GHSA-2xrw-5p2q-h55j).
  The full npm audit, including build tools, reported zero vulnerabilities.
- `zbus` and `zbus_macros` 5.19.3 with `zvariant` 5.15.3 and `zvariant_utils` 4.2.2
  cover [RUSTSEC-2026-0724](https://rustsec.org/advisories/RUSTSEC-2026-0724.html),
  [RUSTSEC-2026-0740](https://rustsec.org/advisories/RUSTSEC-2026-0740.html) and
  [RUSTSEC-2026-0752](https://api.osv.dev/v1/vulns/RUSTSEC-2026-0752).
  The last advisory also affects the earlier 5.19.2 backport.

OSV returned three unmaintained-crate notices across the 461 registry packages in the desktop
lock. The stable Tauri opener 2.7.3 and single-instance 2.5.5 plugins still need `zbus` 5.
Their [migration to 6](https://github.com/tauri-apps/plugins-workspace/issues/3716) remains
open. Cargo 1.99.0 locked normal and build graphs showed these dependencies on Linux x64
(both plugins) and FreeBSD x64 (opener only). Windows x64 Direct and Store selected none of
them. The Windows `cargo-deny --locked check` passed without ignores. These were dependency
checks. Native builds, installed tests and a new Scorecard scan on main remain separate.

The weekly audit checked 362 entries. Keep the optional Voice Designer, bundled CPython
and dictation findings below under review independently of the GitHub dependency alerts.

## December 27, 2026 follow-up

The weekly advisory audit checked 344 package and runtime entries after the dependency refresh.
The npm, server and CPU and CUDA Chatterbox lock checks passed. The separate Windows runtime
reports still require follow-up. The TTSNative maintainer will review these again on January 4,
2027 or when a compatible upstream fix appears.

- Tauri 2.13.1 and tauri-utils 2.11.1 removed Chrono from the resolved desktop lock.
  The [latest Scorecard review](#scorecard-28-on-december-27-2026) covers the remaining D-Bus paths.
- The [published Qwen wheel](https://pypi.org/project/qwen-tts/0.1.1/) still pins Transformers
  4.57.3 and Accelerate 1.12.0. [Removing its demo dependencies](https://github.com/QwenLM/Qwen3-TTS/pull/402)
  remains open. The optional Windows pack still reports Accelerate, Transformers, Pillow
  and orjson advisories. Keep the existing fixed model inventory and local-only loading.
- The bundled CPython 3.12.16 audit now reports PSF-2026-47, 48, 49, 50, 51, 53 and 55.
  The app rejects control characters in Audiobookshelf addresses before making requests
  and drive-qualified archive components before extracting the verified Whisper source.
  These checks address specific input paths. The interpreter findings stay open pending
  a verified patched distribution.
- [CVE-2026-150756](https://osv.dev/vulnerability/CVE-2026-150756) reports a problem in
  whisper-server through 1.9.6. The dictation integration runs the local CLI with verified
  model files. Recheck the shared encoder when a newer release is available.

## Desktop Rust lockfile

### Scorecard #28 on December 27, 2026

The [scan of main](https://github.com/carsonmcrae/ttsnative/actions/runs/52216076458) at
[d72957e0](https://github.com/carsonmcrae/ttsnative/commit/d72957e0140037b7abe61f660fb227d57c5ac83a)
reported four findings. A separate [OSV batch query](https://google.github.io/osv.dev/post-v1-querybatch/)
of all 461 registry entries in the [desktop lock](../../apps/desktop/src-tauri/Cargo.lock)
returned the same four. One is a local denial of service in `zbus`. The other three are
maintenance notices for standalone crates absorbed into `zbus` 6. Chrono is absent from this lock.

The current stable [opener 2.7.3](https://crates.io/api/v1/crates/tauri-plugin-opener/2.7.3/dependencies)
and [single-instance 2.5.5](https://crates.io/api/v1/crates/tauri-plugin-single-instance/2.5.5/dependencies)
both require `zbus ^5.9` where enabled. [Cargo resolves target-specific dependencies together](https://doc.rust-lang.org/cargo/reference/resolver.html#dependency-kinds)
for the lockfile. A newer direct dependency would leave those 5.x paths in place.

Cargo 1.100.0 resolved the following graphs with `cargo tree --locked --target <triple> --edges normal,build`
on the desktop manifest, both with and without the `store` feature. These checks establish dependency
selection only. Native builds and device testing remain separate.

| Target checked                                                            | Path to the four flagged packages                                                                                                    |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Windows x64 and ARM64                                                     | Absent                                                                                                                               |
| macOS ARM64 and x64, iOS ARM64 and ARM64 simulator, Android ARM64 and x64 | Absent from the current desktop manifest on these targets. Recheck each platform's actual manifest and features before distribution. |
| Linux x64                                                                 | Opener and single-instance                                                                                                           |
| FreeBSD x64                                                               | Opener. Its manifest also enables D-Bus on DragonFly, NetBSD and OpenBSD.                                                            |

**Near-term mitigation.** A permitted D-Bus peer can stop an affected process from receiving
messages. [RustSec](https://rustsec.org/advisories/RUSTSEC-2026-0724.html) lists 6.9.0 as the
first fixed 6.x version. The [5.19.1 release](https://github.com/z-galaxy/zbus/releases/tag/zbus-5.19.1)
also backports the fix. A dry run of `cargo update -p zbus --precise 5.19.1 --dry-run` selected
only `zbus` and `zbus_macros` 5.19.1. Both clear the [14-day policy](../../CONTRIBUTING.md)
by January 10, 2027 at 7:01 p.m. Central, based on their
[crate](https://crates.io/api/v1/crates/zbus/5.19.1) and
[macro](https://crates.io/api/v1/crates/zbus_macros/5.19.1) publication times.

**December 29 recheck.** [RustSec PR #3841](https://github.com/rustsec/advisory-db/pull/3841)
merged on December 28. [OSV](https://api.osv.dev/v1/vulns/RUSTSEC-2026-0724) now recognizes
5.19.1 as patched. The alert on [main at cba1b563](https://github.com/carsonmcrae/ttsnative/commit/cba1b563db12afb0937e10426b6e3a01297d8f94)
still lists all four findings. The stable plugin versions and target constraints above remain
unchanged. Recheck the two crate versions and OSV at cooldown expiry. The backport addresses
the availability problem and leaves the three maintenance notices open.

**Closure criteria.** Review [both Tauri plugin migrations](https://github.com/tauri-apps/plugins-workspace/issues/3716)
on January 4. Once compatible stable plugins clear cooldown, update both paths to a patched
`zbus` 6 release (at least 6.12.0). Confirm the 5.x path and all three standalone crates are gone
from the full lock. Repeat the OSV and target checks, test opener routing and single-instance
forwarding, and verify [alert #28](https://github.com/carsonmcrae/ttsnative/security/code-scanning/28)
is resolved by a fresh scan of `main`. Keep native Linux/BSD release qualification separate
until the applicable GTK and session-bus tests pass.

### Desktop advisory history and disposition

The previously certified Windows x64 Direct and Store builds compiled none of the six crates in the historical review. The Windows
Cargo audit applies to the x64 Windows graph. The full lock also includes target-specific and
inactive optional paths. Native Linux/BSD GTK and D-Bus dependencies still need platform-specific
qualification. [Direct build](https://github.com/carsonmcrae/ttsnative/actions/runs/47035987919/job/144012385308) ·
[Store build](https://github.com/carsonmcrae/ttsnative/actions/runs/47035987919/job/144012385245) ·
[Windows Cargo audit](https://github.com/carsonmcrae/ttsnative/actions/runs/47035763480/job/144011421615)

| Advisory and version                                                                                 | TTSNative dependency path and exposure                                                                     | Owner, earliest eligibility, next review and resolution                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [RUSTSEC-2024-0429](https://rustsec.org/advisories/RUSTSEC-2024-0429.html), `glib` 0.18.5            | Tauri, Wry and related GTK/WebKit crates. Native Linux/BSD runtime unsoundness.                            | The Tauri 2.13.0 lock resolves `glib` 0.22.11. Confirm the integrated scan and complete target builds and smoke checks before a new native distribution.                                                                                |
| [RUSTSEC-2024-0370](https://rustsec.org/advisories/RUSTSEC-2024-0370.html), `proc-macro-error` 1.0.4 | GTK macro crates. Unmaintained Linux/BSD build-time tooling.                                               | The Tauri 2.13.0 lock no longer includes `proc-macro-error`. Confirm the integrated scan and qualify the relevant target build.                                                                                                         |
| [RUSTSEC-2026-0724](https://rustsec.org/advisories/RUSTSEC-2026-0724.html), `zbus` 5.19.0            | Opener on Linux/BSD and single-instance on Linux. A local D-Bus peer can interrupt message handling.       | Fixed by the January 1 update to 5.19.3.                                                                                                                                                                                                |
| [RUSTSEC-2026-0371](https://rustsec.org/advisories/RUSTSEC-2026-0371.html), `zbus_names` 4.3.4       | `zbus` and `zbus_macros` 5.19 through opener and single-instance. Unmaintained Linux/BSD D-Bus dependency. | Maintainer and Tauri plugins. Earliest after both compatible releases clear cooldown. Review **January 4, 2027**. Move both plugin paths to `zbus` 6, confirm old names package is absent, check opener and second-instance forwarding. |
| [RUSTSEC-2026-0370](https://rustsec.org/advisories/RUSTSEC-2026-0370.html), `zvariant` 5.15.3        | The same plugin paths through `zbus`. Unmaintained Linux/BSD wire-format library.                          | Maintainer and Tauri plugins. Same eligibility and January 4 review. Require both migrations and removal of the standalone wire crate.                                                                                                  |
| [RUSTSEC-2026-0372](https://rustsec.org/advisories/RUSTSEC-2026-0372.html), `zvariant_derive` 5.15.0 | `zvariant` on the same paths. Unmaintained Linux/BSD build-time derives.                                   | Maintainer and Tauri plugins. Same eligibility and January 4 review. Require both migrations and removal of the standalone derive crate.                                                                                                |
| [RUSTSEC-2026-0543](https://rustsec.org/advisories/RUSTSEC-2026-0543.html), `chrono` 0.4.45          | Historical optional edge through `tauri-utils` and `serde_with`.                                           | Resolved in the 2.8.0 lock with Tauri 2.13.1 and tauri-utils 2.11.1.                                                                                                                                                                    |

The December 10 dependency rollup uses filelock 4.3.0 for both the server and Chatterbox.
For the December 11 rollup, the maintainer approved early qualification for Tauri 2.13.0,
`actions/setup-node` 7.2.0, and minimatch 11.0.12. The Tauri pin requires `tauri-build` 2.8.0
and the matching Tauri family in Cargo.lock. The ordinary dependency age policy remains in place.

The December 11 ESLint and TypeScript ESLint build-tool overrides used minimatch 11.0.12. This fixed
[GHSA-cf2h-pxjq-68xw](https://github.com/advisories/GHSA-cf2h-pxjq-68xw),
[GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4),
[GHSA-hqmv-qgp3-jx75](https://github.com/advisories/GHSA-hqmv-qgp3-jx75),
[GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w), and the newer
[upstream matcher-cache advisory](https://github.com/isaacs/minimatch/security/advisories/GHSA-49wm-jrhm-7jr8).
Remove the scoped overrides when normal resolution retains an unaffected version on all three paths.

The December 10 locked-Python gate also found `orjson` 3.12.0 through the worker's
locked Gradio graph, marked `sys_platform == 'never'` in both exported Chatterbox
inventories. Chatterbox now omits the unused demo from its version-specific dependency
metadata. Regenerating the lock removed 23 demo-only packages. CPU and CUDA package
sets matched the previous installable sets on Windows x64, Linux x64 and ARM64, and
macOS x64 and ARM64. Retained package sources and archive hashes matched.
The separate Voice Designer Windows pack still pins 3.13.0.
[PYSEC-2026-4403](https://osv.dev/vulnerability/PYSEC-2026-4403),
[4404](https://osv.dev/vulnerability/PYSEC-2026-4404),
[4405](https://osv.dev/vulnerability/PYSEC-2026-4405), and
[4406](https://osv.dev/vulnerability/PYSEC-2026-4406) were reported. PyPI's latest
release was 3.13.0 at review. The maintainer owns the next review when an unaffected
release or compatible upstream dependency change is available. Require a fresh audit
of both extras and the Windows pack, plus normal runtime qualification.

The regenerated Tauri 2.13.0 lock clears the two GTK findings. For release acceptance,
audit both the lock and the Windows target. Use
clean Direct and Store builds to verify WebView2 startup and recovery, opener routing, single-instance
forwarding, shutdown, and the channel-appropriate updater path. Require native launch, GTK and
session-bus checks before changing native Linux/BSD availability. The Tauri 2.13 upstream lock is
candidate evidence. Retain the TTSNative graph and tested artifact hashes as acceptance evidence.
[Tauri 2.13 release](https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.0) ·
[zbus migration](https://github.com/tauri-apps/plugins-workspace/issues/3716) ·
[Cargo weak dependencies](https://github.com/rust-lang/cargo/pull/16424) ·
[serde_with Chrono](https://github.com/jonasbb/serde_with/issues/1040)

## Voice Designer Python runtime

This separate optional pack runs inference on the Windows x64 host with compatible NVIDIA CUDA.
The worker uses the two pinned local safetensors checkpoints and accepts text and managed WAV
references. It disables remote model code and Hub access and uses local, safetensors-only loading.
Process separation limits the interfaces exposed by the worker. The process still runs with the
host user's privileges. Native distribution and package installation remain within the trusted
software supply chain.

**Owner and review.** The TTSNative maintainer tracks these findings with upstream Qwen, Accelerate,
Transformers and Pillow. Review all of them on **December 17, 2026**, or on a compatible upstream
release. Tracked for the current verified pack. A trust-boundary regression, arbitrary model loading
or enabling image/demo endpoints requires re-triage before shipping.

| Advisory                                                                                                  | Installed path and exposure                                                                                                                                                                                                        | Earliest eligible remediation and resolution                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [GHSA-4j2p-28q2-5m79](https://github.com/advisories/GHSA-4j2p-28q2-5m79), PYSEC-2026-3804, CVE-2026-69112 | Qwen 0.1.1 pins Accelerate 1.12.0. Checkpoint-loading boundary issue. The intended inference path uses fixed, verified, single-file checkpoints. A clean index result for newer versions does not resolve the underlying behavior. | No verified upstream fix or date. Resolve with enforceable checkpoint boundaries and a genuinely fixed, supported dependency or loader. [Accelerate discussion](https://github.com/huggingface/accelerate/issues/4525) |
| [GHSA-29pf-2h5f-8g72](https://github.com/advisories/GHSA-29pf-2h5f-8g72), PYSEC-2026-2289                 | Qwen pins Transformers 4.57.3. Model configuration loading. The runtime uses verified local configuration and offline controls.                                                                                                    | A compatible released Qwen migration past cooldown. The advisory is patched in Transformers 5.3.0 and the combined candidate must clear all six findings.                                                              |
| [GHSA-69w3-r845-3855](https://github.com/advisories/GHSA-69w3-r845-3855), PYSEC-2026-2288                 | Same pin. Trainer issue. The app uses only inference.                                                                                                                                                                              | Same Qwen migration, with Transformers 5.0.0rc3 or later for this advisory and a supported stable release for shipping.                                                                                                |
| [GHSA-fgcw-684q-jj6r](https://github.com/advisories/GHSA-fgcw-684q-jj6r), PYSEC-2026-2290                 | Same pin. LightGlue model loading. The two selected models are Qwen voice models.                                                                                                                                                  | Same migration. This advisory is fixed in 5.5.0.                                                                                                                                                                       |
| [GHSA-x9r9-c232-4q39](https://github.com/advisories/GHSA-x9r9-c232-4q39), PYSEC-2026-4174                 | Same pin. Remote generation code. The private worker selects built-in generation methods for checked local models.                                                                                                                 | Same migration. OSV listed through 5.8.1, with no match in 5.9.0 for this ID. Verify source behavior and the combined candidate.                                                                                       |
| [GHSA-xrqw-3rrv-vx5w](https://github.com/advisories/GHSA-xrqw-3rrv-vx5w), PYSEC-2026-3929                 | Same pin. Pretrained save paths. Saving a voice writes audio and transcript metadata.                                                                                                                                              | Same migration. This advisory is fixed in 5.10.0.                                                                                                                                                                      |
| [PYSEC-2025-217](https://osv.dev/vulnerability/PYSEC-2025-217), CVE-2025-14929                            | Same pin. X-CLIP checkpoint conversion. The worker exposes fixed voice inference.                                                                                                                                                  | Same migration. OSV listed through 5.0.0rc0. Verify the combined candidate.                                                                                                                                            |

Transformers 5.10.0 was the earliest tested version with no OSV matches across the six findings.
Both upstream Qwen migrations are open. Qualify VoiceDesign and Base with existing reference files
after a compatible release. [Qwen #383](https://github.com/QwenLM/Qwen3-TTS/pull/383) · [Qwen #360](https://github.com/QwenLM/Qwen3-TTS/pull/360)

### Pillow

Pillow 12.3.0 enters through Qwen's Gradio demo dependency. The app's worker handles text and WAV
audio. The listed image operations are outside that entry point. This is an installed dependency
surface on the optional Windows pack. The owner and December 17 review above apply to each ID
below. Pillow 13.0.0, the published fix, has cleared cooldown. A compatible Gradio and Hub graph
or a published Qwen optional demo extra must clear cooldown before use. Resolve by removing
Pillow from the audited inference environment or qualifying the patched version with clean
dependency resolution and inference acceptance. [Pillow 13.0.0](https://pillow.readthedocs.io/en/stable/releasenotes/13.0.0.html)

| Advisory                                                                 | Aliases                          | Severity | Affected component                    | Introduced                |
| ------------------------------------------------------------------------ | -------------------------------- | -------- | ------------------------------------- | ------------------------- |
| [GHSA-22hg-r758-rrw9](https://github.com/advisories/GHSA-22hg-r758-rrw9) | CVE-2026-112390                  | high     | MIC/TIFF availability                 | 7.2.0 and later           |
| [GHSA-24rc-8hj2-v98c](https://github.com/advisories/GHSA-24rc-8hj2-v98c) | CVE-2026-96638                   | moderate | BMP availability                      | 9.1.0 and later           |
| [GHSA-254f-3936-288h](https://github.com/advisories/GHSA-254f-3936-288h) | CVE-2026-112391                  | moderate | PDF availability                      | 5.1.0 and later           |
| [GHSA-27h8-gf7j-v5hc](https://github.com/advisories/GHSA-27h8-gf7j-v5hc) | CVE-2026-112392, PYSEC-2026-4326 | high     | Image filter crash                    | All prior versions listed |
| [GHSA-332p-7hrc-92wf](https://github.com/advisories/GHSA-332p-7hrc-92wf) | CVE-2026-112393                  | critical | TIFF encoder memory corruption        | 2.0.0 and later           |
| [GHSA-3j72-p6qg-6xp7](https://github.com/advisories/GHSA-3j72-p6qg-6xp7) | CVE-2026-96642, PYSEC-2026-4341  | high     | Archive availability                  | All prior versions listed |
| [GHSA-4558-3h8r-v8xp](https://github.com/advisories/GHSA-4558-3h8r-v8xp) | CVE-2026-112394, PYSEC-2026-4327 | moderate | Packed-pixel decoder memory over-read | All prior versions listed |
| [GHSA-462x-pgg6-55fp](https://github.com/advisories/GHSA-462x-pgg6-55fp) | CVE-2026-112395                  | moderate | TIFF decoder memory over-read         | 8.2.0 and later           |
| [GHSA-4rm8-3hmm-39fg](https://github.com/advisories/GHSA-4rm8-3hmm-39fg) | CVE-2026-96641, PYSEC-2026-4340  | moderate | Native integer undefined behavior     | All prior versions listed |
| [GHSA-4rr5-89j8-mwwm](https://github.com/advisories/GHSA-4rr5-89j8-mwwm) | CVE-2026-112396, PYSEC-2026-4328 | moderate | TIFF encoder memory safety            | 11.3.0 and later          |
| [GHSA-58r4-6rv3-gfh8](https://github.com/advisories/GHSA-58r4-6rv3-gfh8) | CVE-2026-112397, PYSEC-2026-4329 | high     | Morphology memory safety              | All prior versions listed |
| [GHSA-5x8w-8jj5-q52h](https://github.com/advisories/GHSA-5x8w-8jj5-q52h) | CVE-2026-112398, PYSEC-2026-4330 | critical | FlashPix/JPEG memory corruption       | All prior versions listed |
| [GHSA-5xm2-6676-qcp9](https://github.com/advisories/GHSA-5xm2-6676-qcp9) | CVE-2026-112399                  | high     | APNG resource exhaustion              | 8.1.0 and later           |
| [GHSA-654x-cwwv-5j9c](https://github.com/advisories/GHSA-654x-cwwv-5j9c) | CVE-2026-114501, PYSEC-2026-4336 | moderate | Arrow export memory disclosure        | 11.2.1 and later          |
| [GHSA-65qm-jvmh-6pqg](https://github.com/advisories/GHSA-65qm-jvmh-6pqg) | CVE-2026-112400                  | high     | GIF resource exhaustion               | 9.2.0 and later           |
| [GHSA-74r2-7ff9-mjj2](https://github.com/advisories/GHSA-74r2-7ff9-mjj2) | CVE-2026-112401                  | moderate | GIF CPU exhaustion                    | 5.4.0 and later           |
| [GHSA-78g4-xqwv-q3g8](https://github.com/advisories/GHSA-78g4-xqwv-q3g8) | None listed                      | high     | Bundled OpenJPEG memory corruption    | 11.1.0 and later          |
| [GHSA-7mwm-ghpf-9vrm](https://github.com/advisories/GHSA-7mwm-ghpf-9vrm) | CVE-2026-112402, PYSEC-2026-4331 | high     | Image transform memory safety         | All prior versions listed |
| [GHSA-8g5g-8vmr-9782](https://github.com/advisories/GHSA-8g5g-8vmr-9782) | CVE-2026-112403, PYSEC-2026-4332 | critical | JPEG decoder memory corruption        | All prior versions listed |
| [GHSA-9v9v-9qvf-h2hj](https://github.com/advisories/GHSA-9v9v-9qvf-h2hj) | CVE-2026-96644, PYSEC-2026-4343  | high     | Windows WMF/EMF memory over-read      | All prior versions listed |
| [GHSA-c6hw-5grf-ff96](https://github.com/advisories/GHSA-c6hw-5grf-ff96) | CVE-2026-112404                  | high     | TIFF decoder memory disclosure        | 8.1.0 and later           |
| [GHSA-cp9v-662q-vvx9](https://github.com/advisories/GHSA-cp9v-662q-vvx9) | CVE-2026-112405, PYSEC-2026-4333 | high     | Image merge crash                     | 12.0.0 and later          |
| [GHSA-f2g6-542v-9j58](https://github.com/advisories/GHSA-f2g6-542v-9j58) | CVE-2026-112406                  | high     | PDF availability                      | 5.1.0 and later           |
| [GHSA-fc9g-5qg7-mf45](https://github.com/advisories/GHSA-fc9g-5qg7-mf45) | CVE-2026-112891                  | moderate | GIF CPU exhaustion                    | 9.2.0 and later           |
| [GHSA-g4qv-2jxx-769h](https://github.com/advisories/GHSA-g4qv-2jxx-769h) | CVE-2026-96643, PYSEC-2026-4342  | high     | PNG EXIF CPU exhaustion               | 11.0.0 and later          |
| [GHSA-g7cr-3p24-7wf7](https://github.com/advisories/GHSA-g7cr-3p24-7wf7) | CVE-2026-96778                   | high     | JPEG encoder memory corruption        | 9.4.0 and later           |
| [GHSA-g842-9rc4-69pw](https://github.com/advisories/GHSA-g842-9rc4-69pw) | CVE-2026-96637, PYSEC-2026-4338  | high     | SPIDER resource exhaustion            | All prior versions listed |
| [GHSA-gg2r-wvfm-q9rx](https://github.com/advisories/GHSA-gg2r-wvfm-q9rx) | CVE-2026-112892                  | high     | MSP resource exhaustion               | 4.1.0 and later           |
| [GHSA-j4m9-6w36-pw47](https://github.com/advisories/GHSA-j4m9-6w36-pw47) | CVE-2026-112893                  | high     | FreeType memory safety                | 10.0.0 and later          |
| [GHSA-jg86-v3jv-hrpm](https://github.com/advisories/GHSA-jg86-v3jv-hrpm) | CVE-2026-112894                  | high     | PDF CPU exhaustion                    | 5.1.0 and later           |
| [GHSA-mrfp-p49p-3hf2](https://github.com/advisories/GHSA-mrfp-p49p-3hf2) | CVE-2026-96640                   | high     | PDF resource exhaustion               | 5.1.0 and later           |
| [GHSA-p4wg-p73j-c528](https://github.com/advisories/GHSA-p4wg-p73j-c528) | CVE-2026-112895                  | high     | PDF availability                      | 5.1.0 and later           |
| [GHSA-p8hx-v2p6-rp84](https://github.com/advisories/GHSA-p8hx-v2p6-rp84) | CVE-2026-96636, PYSEC-2026-4337  | moderate | MPO/DCX resource exhaustion           | All prior versions listed |
| [GHSA-pchr-8j38-3x4p](https://github.com/advisories/GHSA-pchr-8j38-3x4p) | CVE-2026-112896, PYSEC-2026-4334 | high     | TIFF encoder memory over-read         | All prior versions listed |
| [GHSA-q45j-58j2-45rg](https://github.com/advisories/GHSA-q45j-58j2-45rg) | CVE-2026-112897                  | high     | TIFF/JPEG decoder memory disclosure   | 5.3.0 and later           |
| [GHSA-rfgq-q3w2-pmv2](https://github.com/advisories/GHSA-rfgq-q3w2-pmv2) | CVE-2026-112898                  | moderate | Quantization memory disclosure        | 9.1.0 and later           |
| [GHSA-v9pv-5gc8-w2m6](https://github.com/advisories/GHSA-v9pv-5gc8-w2m6) | CVE-2026-96639, PYSEC-2026-4339  | critical | Multiframe native memory safety       | 11.0.0 and later          |
| [GHSA-vx6w-vv9f-6gvg](https://github.com/advisories/GHSA-vx6w-vv9f-6gvg) | CVE-2026-112899                  | moderate | EPS/Ghostscript resource exhaustion   | 2.3.0 and later           |
| [GHSA-w889-685w-c8fh](https://github.com/advisories/GHSA-w889-685w-c8fh) | CVE-2026-112900                  | critical | Ghostscript argument injection        | 2.6.0 and later           |
| [GHSA-wqgw-9xfh-qf2g](https://github.com/advisories/GHSA-wqgw-9xfh-qf2g) | CVE-2026-128066                  | moderate | TIFF/EXIF resource exhaustion         | All prior versions listed |
| [GHSA-xcvg-w56q-r89m](https://github.com/advisories/GHSA-xcvg-w56q-r89m) | CVE-2026-128067                  | high     | TIFF encoder memory corruption        | All prior versions listed |
| [GHSA-xgh8-jp6q-p5x8](https://github.com/advisories/GHSA-xgh8-jp6q-p5x8) | CVE-2026-112901, PYSEC-2026-4335 | moderate | XBM CPU exhaustion                    | All prior versions listed |
| [GHSA-xvh5-g6gv-559v](https://github.com/advisories/GHSA-xvh5-g6gv-559v) | CVE-2026-112902, PYSEC-2026-4363 | high     | TIFF encoder memory disclosure/crash  | 5.4.0 and later           |

## Native inventory triage

The initial exact-tag interpreter audit found 23 records for bundled Windows CPython 3.12.14
and 21 for Voice Designer 3.11.16, including aliases. CPython 3.12.16 and 3.11.18 had no
matches in the comparison and are available in a matching Windows build series past cooldown.
The maintainer owns interpreter qualification and reviews all rows on **December 10, 2026**.
Resolve each affected shipping path by testing the newer interpreter, verifying the bundled
build tag and digest, and rerunning the advisory audit and relevant packaged checks.
The release candidate pins uv 0.13.8 and CPython 3.12.16. The verified Windows standalone archive
reconciled against 43 production distributions, including the application. The unchanged server
lock passed focused archive and real CPU/CUDA source checks. Protected Direct and Store acceptance
remains pending. See [Windows release security history](release-security-history.md) for the
published 3.12.14 runtimes and historical-install policy. [CPython releases](https://www.python.org/doc/versions/) ·
[Windows build release](https://github.com/astral-sh/python-build-standalone/releases/tag/20261110) ·
[uv Python catalog](https://github.com/astral-sh/uv/blob/0.13.8/crates/uv-python-managed/download-metadata.json#L78422-L78438)

CVE-2026-15310 affects versions before 3.10.22 and the 3.11, 3.12, 3.13 and 3.14 branches
before 3.11.17, 3.12.15, 3.13.16 and 3.14.8 respectively. It also affects the 3.15
prerelease line before rc2. CPython bounds ZIP decompressor output in the fixed releases.
The qualified 3.12.16 interpreter accepted ordinary bzip2 and LZMA document members and
recovered after the application refused a smaller archive budget. Zstandard ZIP support
is absent from that interpreter. Both Chatterbox extras and Voice Designer used 3.11.16 in
the original tested installations. Voice Designer now pins 3.11.18, which changes its verified
runtime fingerprint and requires the installed upgrade test. Chatterbox selects its interpreter
separately. The optional interpreter review remains tracked for the audio and text inference paths
with app-controlled model artifacts.
Packaged server acceptance remains a release gate because the server handles untrusted archives.
Reassess that disposition if an optional worker gains a reachable untrusted archive path.
[PSF version ranges and fix references](https://github.com/psf/advisory-database/blob/main/advisories/python/PSF-2026-39.json)

| CVE and reference                                                                                | Affected pinned interpreter and app exposure                                                                                                                                                                                                                               | Qualification                                                                                                                        |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| CVE-2026-15310 / PSF-2026-39 [PSF record](https://www.cve.org/CVERecord?id=CVE-2026-15310)       | Published Direct 3.12.14 and optional 3.11.16 environments match. The server accepts DOCX, EPUB, FB2 ZIP, portable backups and voice packages through reviewed archive paths. The optional inference workers accept audio and text and use app-controlled model artifacts. | CPython 3.12.15 and 3.11.17 introduced the fix. Qualify 3.12.16 before Windows publication. Review optional interpreters separately. |
| CVE-2024-3220 / PSF-2025-2 [CPython #159428](https://github.com/python/cpython/issues/159428)    | Both. Windows MIME type lookup may read local definitions. Review host file permissions and server media responses.                                                                                                                                                        | Track local exposure through interpreter qualification.                                                                              |
| CVE-2026-15806 / PSF-2026-36 [CPython #155694](https://github.com/python/cpython/issues/155694)  | Both. urllib basic-auth credential storage. Core app downloads use HTTPS allowlists and the Designer worker is configured offline.                                                                                                                                         | Track and verify no authenticated urllib path is enabled.                                                                            |
| CVE-2026-17084 / PSF-2026-37 [CPython #155292](https://github.com/python/cpython/issues/155292)  | Both. Stringprep normalization. Approved artifact downloads use fixed hosts. Review general URL paths separately.                                                                                                                                                          | Track and qualify known host, LAN and model origins.                                                                                 |
| CVE-2026-19672 / PSF-2026-38 [CPython #156000](https://github.com/python/cpython/pull/156000)    | Both tags matched. The affected tarfile behavior is POSIX-only per PSF. Dictation source extraction uses an admitted archive digest and explicit member validation.                                                                                                        | Track native POSIX qualification.                                                                                                    |
| CVE-2026-87910 / PSF-2026-40 [CPython #157266](https://github.com/python/cpython/pull/157266)    | Both. Tarfile link handling. App-managed dictation source extraction rejects links and uses the pinned archive.                                                                                                                                                            | Track and verify extraction checks with the patched interpreter.                                                                     |
| CVE-2026-82049 / PSF-2026-41 [CPython #157190](https://github.com/python/cpython/issues/157190)  | Both. Tarfile link handling. Same dictation archive controls.                                                                                                                                                                                                              | Track and verify extraction checks with the patched interpreter.                                                                     |
| CVE-2026-12345 / PSF-2026-42 [CPython #157579](https://github.com/python/cpython/issues/157579)  | 3.12.14. Temporary-directory cleanup with a concurrent local filesystem actor. Application staging uses app-managed randomized directories.                                                                                                                                | Track and verify packaged staging and repair.                                                                                        |
| CVE-2026-19445 / PSF-2026-43 [CPython #158504](https://github.com/python/cpython/pull/158504)    | Both. Server-side TLS context switching. The reviewed app configuration uses a single certificate context.                                                                                                                                                                 | Verify TLS modes stay within the reviewed configuration.                                                                             |
| CVE-2026-19553 / PSF-2026-44 [CPython #156793](https://github.com/python/cpython/issues/156793)  | Both. SSL object hostname validation. Model origins are allowlisted. Review other client TLS paths.                                                                                                                                                                        | Track and verify downloads and LAN HTTPS.                                                                                            |
| CVE-2026-114583 / PSF-2026-45 [CPython #160097](https://github.com/python/cpython/issues/160097) | Both. Tarfile extraction filters. Same digest and explicit member-type checks on the app's dictation source build.                                                                                                                                                         | Track and qualify the patched build and archive checks.                                                                              |
| CVE-2026-115557 / PSF-2026-46 [CPython #160042](https://github.com/python/cpython/pull/160042)   | Both. Trust of compromised TLS intermediates. Pinned artifact hashes provide a separate check. General HTTPS paths still require interpreter and trust-store qualification.                                                                                                | Prioritize the bundled update and verify TLS servicing.                                                                              |

- [CVE-2026-110810](https://github.com/advisories/GHSA-v488-xqq5-cf9f) describes a local model loader
  issue through 1.9.4. The managed 1.8.3 pins predate the fix. The replacement uses the 1.9.6 native
  source release and official Windows CPU build b5907, a 1.9.6 build published November 20.
  Both revisions contain the upstream fix. Audit the Windows binary's exact source commit and the
  native source tag. The app selects checksum-verified English model bytes and accepts WAV audio.
  Confirm installed Windows setup, rejection of the old runtime, and offline transcription before
  release. [Upstream fix](https://github.com/ggml-org/whisper.cpp/commit/60c0be6ac8fa71b1a2ae2dd938a31a34a508e774)
- The same Whisper audit lists [CVE-2025-14569](https://nvd.nist.gov/vuln/detail/CVE-2025-14569)
  and [CVE-2026-10298](https://nvd.nist.gov/vuln/detail/CVE-2026-10298) through 1.8.2, and
  [CVE-2026-17512](https://nvd.nist.gov/vuln/detail/CVE-2026-17512) on a later 1.8.4 build.
  [CVE-2026-17513](https://nvd.nist.gov/vuln/detail/CVE-2026-17513) lists affected commit `95ea8f9b`
  without a complete affected range. The intake pins and app input boundary still apply.
  Review native versions and features when advisory coverage lacks a complete range.
