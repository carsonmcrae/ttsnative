# Supply chain

> **In short:** every dependency is locked, versions must have been public for two weeks, nothing runs
> install scripts, downloads are checksum-verified, and CI audits dependencies, secrets and code.

## Controls

The [dependency coverage matrix](dependency-coverage.md) lists the audit and publication gates.
The [advisory tracking register](dependency-tracking.md) records remaining findings and review dates.

| Control                                                                                                                                                                                                                                                          | Where                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Exact npm versions, `save-exact`, committed `package-lock.json`                                                                                                                                                                                                  | `package.json`, `.npmrc`                                |
| `ignore-scripts=true` — no package runs install hooks (audited: none of the 519 packages needs one)                                                                                                                                                              | `.npmrc`                                                |
| Locked Python environments, `uv sync --frozen`                                                                                                                                                                                                                   | `apps/server/uv.lock`, `apps/chatterbox-worker/uv.lock` |
| Existing cloning installs record the worker lock's SHA-256 and are offered an update when it changes                                                                                                                                                             | `apps/server/src/ltts/engines/chatterbox_env.py`        |
| 14-day release cool-down: `exclude-newer = "14 days"` in both Python projects and `min-release-age=14` for npm                                                                                                                                                   | `apps/*/pyproject.toml`, `.npmrc`                       |
| Pinned uv binary with SHA-256 for six platforms                                                                                                                                                                                                                  | `scripts/toolchain.json`                                |
| Pinned model artifacts with SHA-256 and host allow-list                                                                                                                                                                                                          | `apps/server/src/ltts/modelstore/manifest.json`         |
| Production npm advisory gate, target-aware Python lock auditing, and optional pack and native inventory reports                                                                                                                                                  | `npm run security`, CI and release verification         |
| Secret scanning (gitleaks), CodeQL (JS/TS + Python), dependency review on PRs (fails on high severity, covers both Python lockfiles)                                                                                                                             | `.github/workflows`                                     |
| Dependabot waits 14 days for version updates, or 30 for npm majors and the Chatterbox worker. [Security updates](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#cooldown) bypass this wait.               | `.github/dependabot.yml`                                |
| No language, runtime or package manager without its tooling: a file that brings in PHP, Ruby, Go, the JVM, .NET, a second JavaScript or Python package manager or a container image fails CI until its Dependabot entry, audit and scanner coverage come with it | `scripts/check-ecosystems.mjs`                          |
| License inventory that fails on unreviewed copyleft or unknown licences                                                                                                                                                                                          | `npm run licenses`                                      |
| GitHub Actions pinned to commit SHAs                                                                                                                                                                                                                             | `.github/workflows`                                     |
| Windows app: Tauri crates pinned exactly (each at least 14 days old when chosen), `Cargo.lock` committed, Rust toolchain pinned                                                                                                                                  | `apps/desktop/src-tauri`                                |
| Windows app runtime: Python from python-build-standalone installed by the pinned uv (verified), server packages hash-checked from the lock, Kokoro by the model store; recorded in `desktop-runtime-manifest.json`                                               | `scripts/desktop/build-runtime.mjs`                     |
| Release artifacts: SBOMs (web, server, Chatterbox CPU and CUDA, Voice Designer, desktop shell), `SHA256SUMS.txt`, build provenance, update signature verified against the app's key                                                                              | `.github/workflows/release.yml`                         |

### Pages action exception on December 28, 2026

The maintainer approved an early update for [upload-pages-artifact 5.0.1](https://github.com/actions/upload-pages-artifact/releases/tag/v5.0.1)
in [#204](https://github.com/carsonmcrae/ttsnative/pull/204). The release was 11 days old and
would normally qualify on December 31. The Pages workflow pins the verified tag commit
`184611a949513b20f61dfa428290541c8711cfdf`. The composite action pins
[upload-artifact 7.0.1](https://github.com/actions/upload-artifact/releases/tag/v7.0.1) by full
commit as well. This exception covers only that Pages action release. Future routine Actions
updates follow the same 14-day minimum as other development dependencies.

## Known advisories in the optional Chatterbox environment

`chatterbox-tts` 0.1.7 pins exact, older versions of its machine-learning stack. Where a patched
release is compatible, the worker lifts the pin (`override-dependencies` in
`apps/chatterbox-worker/pyproject.toml`; for torch a `dependency-metadata` entry, because an override
would detach torch from the per-extra PyTorch index). `npm run security` audits both extras against
OSV using the upstream versions for PyTorch's `+cpu` and `+cu126` builds.

| Package           | Pinned by chatterbox    | Locked                    | Why                                                                                                 |
| ----------------- | ----------------------- | ------------------------- | --------------------------------------------------------------------------------------------------- |
| diffusers         | 0.29.0                  | 0.42.1                    | Includes the security fixes in 0.38 and supports the Hugging Face Hub 2.x used by Transformers.     |
| safetensors       | 0.5.3                   | 0.8.0                     | Required by the newer diffusers.                                                                    |
| transformers      | 5.2.0                   | 5.25.1                    | Includes the fix for [GHSA-p9cj-vqc4-6qf6](https://github.com/advisories/GHSA-p9cj-vqc4-6qf6).      |
| torch, torchaudio | 2.6.0 (`+cu124`)        | 2.13.0, 2.11.0 (`+cu126`) | PyTorch 2.13.0 fixes the remaining advisory. TorchAudio 2.11 uses the stable PyTorch ABI.           |
| Pillow            | No (diffusers needs it) | 13.0.0+ttsnative.1        | Includes the upstream [GHSA-rr9w-vmjp-9cg9](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) fix. |
| virtualenv        | No (via s3tokenizer)    | 21.14.10                  | Four advisories in 21.14.5 and 21.14.7, fixed by 21.14.9 ([below](#virtualenv-211410-2026-10-21))   |

The cu126 build supports the same GPUs as cu124 did (sm_50 to sm_90, Maxwell through Hopper). Linux
wheels now need glibc 2.28 or newer.

The Pillow backport uses the public 13.0.0 source and the verified
[upstream fix](https://github.com/python-pillow/Pillow/commit/f1d7ae17507a9131ee5f7599dd045a6ef4d40e08).
The Chatterbox lock pins the resulting CPython 3.11 wheels by URL and SHA-256. The audit records the
Pillow advisory as fixed only when the lock's distribution hashes match the committed manifest.
The checksummed wheels and index are retained at the
[immutable distribution commit](https://github.com/carsonmcrae/ttsnative/tree/253948a0fa244935932458b7732c18f3af87fd8e/vendor/pillow),
an ancestor of `main`. Preserve that commit so existing installers can resolve their locked wheels
during optional Chatterbox setup.
The audit still queries OSV for other advisories on Pillow 13.0.0. Replace the backport with the
upstream wheel when the fixed public release is available, then remove the temporary index settings
and backport-specific audit handling.

Overrides reach people who already installed cloning through **Update available** in Settings →
Engines & models: the install marker records the lock's SHA-256, and a changed lock is offered as an
in-place `uv sync --frozen` ([ADR-8](../architecture/decisions.md)).

### Triage (2026-10-19)

The worker loads one folder of checksum-pinned weights with Hugging Face offline mode forced and only
synthesises. An instrumented load plus clone (CUDA and CPU) made exactly these risky calls:
`AutoTokenizer`/`AutoConfig.from_pretrained` on that local folder, and two `torch.load` calls through the
`weights_only` unpickler (`conds.pt` from the pinned weights, and Perth's checkpoint inside its
hash-pinned wheel). It made no TorchScript, `torch.export`, `torch.compile` or Hub calls.

| Advisory                                                               | Package (fixed in)          | Reachable in the worker?                                                                        | Status                                   |
| ---------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------- |
| GHSA-63cw-57p8-fm3p / PYSEC-2026-2286 (high): `weights_only` unpickler | torch (2.10.0)              | Yes, but only for the two trusted, hash-pinned files above                                      | Fixed                                    |
| GHSA-qfhq-4f3w-5fph / PYSEC-2025-195: `torch.lstm_cell`                | torch (2.10.0)              | No: the voice encoder's `nn.LSTM` uses the fused LSTM kernel                                    | Fixed                                    |
| GHSA-vgrw-7cvw-pwgx / PYSEC-2025-193: `unpack_sequence`                | torch (2.9.1)               | No: not called                                                                                  | Fixed                                    |
| GHSA-3749-ghw9-m3mg / PYSEC-2025-191: local DoS in `mkldnn_max_pool2d` | torch (2.7.1)               | No: not called                                                                                  | Fixed                                    |
| GHSA-887c-mr87-cxwp / PYSEC-2026-1970: `ctc_loss` resource release     | torch (2.8.0)               | No: training-only loss                                                                          | Fixed                                    |
| PYSEC-2026-139: pt2 archive deserialisation                            | torch (not listed for 2.11) | No: no `torch.export` archives are loaded                                                       | Fixed                                    |
| PYSEC-2025-198 to 202: wrong results or assertions in five operators   | torch (2.7.0)               | No: none is used, and three need `torch.compile`                                                | Fixed                                    |
| PYSEC-2025-203 to 209: DoS or overflow in seven operators or Inductor  | torch (2.7.1 to 2.9.0)      | No: none is used and nothing is compiled                                                        | Fixed                                    |
| GHSA-29pf-2h5f-8g72 / PYSEC-2026-2289 (high): config fetches Hub code  | transformers (5.3.0)        | No: offline mode, and the local folder has no `config.json`                                     | Fixed                                    |
| GHSA-fgcw-684q-jj6r / PYSEC-2026-2290 (high): LightGlue remote code    | transformers (5.5.0)        | No: no LightGlue model                                                                          | Fixed                                    |
| GHSA-x9r9-c232-4q39 / PYSEC-2026-4174 (high): custom generate download | transformers (after 5.8.1)  | No: no `custom_generate`, offline mode                                                          | Fixed                                    |
| GHSA-xrqw-3rrv-vx5w / PYSEC-2026-3929 (high): `save_pretrained` paths  | transformers (5.10.0)       | No: nothing is saved                                                                            | Fixed                                    |
| GHSA-rrmf-rvhw-rf47 / PYSEC-2025-194 (low): `torch.jit.script`         | torch (2.13.0)              | No: never called (instrumented run, and no caller in Chatterbox, s3tokenizer or the model code) | Fixed in the Chatterbox worker           |
| GHSA-h35f-9h28-mq5c / PYSEC-2026-3447: sdist `MANIFEST.in` bypass      | setuptools (83.0.0)         | No: the worker never builds an sdist                                                            | Fixed (84.0.0, overriding torch's `<82`) |

The CPU and CUDA 12.6 worker locks use PyTorch 2.13.0 with TorchAudio 2.11.0.
[TorchAudio 2.11 uses PyTorch’s stable ABI](https://docs.pytorch.org/audio/main/installation.html#compatibility-matrix),
which lets the worker use the patched PyTorch release with the existing TorchAudio wheels. The worker
audit includes `PYSEC-2025-194` again. The separately downloaded Voice Designer runtime has its own
audit inventory and its approved pack also uses the patched PyTorch version.

setuptools moved to 84.0.0 (2026-10-19). torch declares `setuptools<82`, but only
`torch.utils.cpp_extension` uses it, to build C++ extensions at runtime, which nothing here does.
setuptools 82 removed `pkg_resources`, which the Perth watermarker imports for one function;
`ltts_chatterbox_worker/compat.py` provides that function (`resource_filename`) from
`importlib.resources` before any model code loads. With torch 2.11 and setuptools 84 the six
real-model tests pass and clone quality is unchanged (mean speaker similarity 0.912; 0.915 and 0.917
before).

### Pillow 13 (2026-10-20)

On 2026-10-20 `pip-audit` began reporting nine advisories against Pillow 12.3.0, which failed the
security job on `main`. All nine are fixed only in 13.0.0 (there is no 12.x backport), so the worker
overrides `pillow>=13.0.0,<14` rather than ignoring them, and takes 13.0.0 through a cool-down
exception ([below](#release-cool-down)).

Pillow is not a Chatterbox requirement. diffusers imports `PIL.Image` and `PIL.ImageOps` for its image
pipelines, so Pillow loads when Chatterbox imports diffusers' attention and activation layers; the only
Pillow API used then is the `Image.Resampling` enum. Chatterbox, Perth, s3tokenizer and librosa never
import PIL, and the worker reads and writes only audio, so none of the affected code runs. Severities
are the GitHub advisory database's.

| Advisory                              | Severity | Affected code                                           | Reachable in the worker? |
| ------------------------------------- | -------- | ------------------------------------------------------- | ------------------------ |
| GHSA-8g5g-8vmr-9782 / CVE-2026-112403 | Critical | JPEG decoder heap overflow                              | No: no image is decoded  |
| GHSA-58r4-6rv3-gfh8 / CVE-2026-112397 | High     | `ImageMorph` out-of-bounds write on zero-width images   | No: not called           |
| GHSA-65qm-jvmh-6pqg / CVE-2026-112400 | High     | GIF `seek` decompression-bomb check                     | No: no image is decoded  |
| GHSA-c6hw-5grf-ff96 / CVE-2026-112404 | High     | TIFF tile and RGBA out-of-bounds read                   | No: no image is decoded  |
| GHSA-p4wg-p73j-c528 / CVE-2026-112895 | High     | PDF page tree or trailer recursion                      | No: Pillow opens no PDFs |
| GHSA-pchr-8j38-3x4p / CVE-2026-112896 | High     | TIFF encoder `ColorMap` out-of-bounds read              | No: no image is encoded  |
| GHSA-q45j-58j2-45rg / CVE-2026-112897 | High     | TIFF short JPEG strips return uninitialised memory      | No: no image is decoded  |
| GHSA-462x-pgg6-55fp / CVE-2026-112395 | Moderate | Tiled TIFF read past the tile buffer                    | No: no image is decoded  |
| GHSA-vx6w-vv9f-6gvg / CVE-2026-112899 | Moderate | EPS `load(scale)` bypasses the decompression-bomb limit | No: no image is decoded  |

Pillow 13 drops Python 3.10 (the worker runs 3.11, and 13.0.0 has cp311 wheels for every platform in
the lock) and removes `Image._show`, the `ImageCms` product fields, `ExifTags.IFD.Makernote` and
type-changing `Image.fromarray(mode=...)`. A search of the installed worker environment found none of
the removed names; its `fromarray(mode=...)` calls are in diffusers and transformers image pipelines the
worker never loads. Gradio declares `pillow<13` and is omitted from Chatterbox's inference lock, and
diffusers accepts any Pillow. The licence is unchanged (MIT-CMU). Only Pillow moved in the lock, and its
15 files match the SHA-256 digests PyPI publishes.

### virtualenv 21.14.10 (2026-10-21)

- **The advisory.** CVE-2026-113725 / GHSA-vxj4-q4g9-crj7 (CVSS 3.1 local, user interaction
  required): before 21.14.7, the bash `activate` script that `virtualenv` writes escapes the
  environment's name for only one of bash's two passes over the prompt, so a name containing
  `\$(...)` runs as commands whenever bash draws the prompt. Published 2026-10-20. On 2026-10-21, 21.14.7 was
  itself reported for three more activation-script issues of the same kind (CVE-2026-113716,
  CVE-2026-113722 and CVE-2026-113724), fixed in 21.14.9.
- **How it got here.** `s3tokenizer` 0.3.0 (a Chatterbox dependency) lists the developer tool
  `pre-commit` as a runtime requirement, and `pre-commit` requires `virtualenv`. Nothing in the
  Chatterbox environment imports `virtualenv` or `pre_commit` (checked in `chatterbox`,
  `s3tokenizer` and the worker), the app never runs `virtualenv` or sources an activation script
  (the environment is made by `uv sync` and the worker is started by its own `python.exe`), and the
  environment's own activation scripts come from uv, not from this package. Triggering it needs
  someone to create an environment with the `virtualenv` command, give it a name holding `\$(...)`,
  and activate it in bash.
- **The fix.** The lock first moved to 21.14.7 (2026-10-12) and, once that version was reported too,
  to 21.14.10 (2026-10-17), through a per-package exception to
  the 14-day cool-down and a floor of `virtualenv>=21.14.9` in `override-dependencies`. Nothing else
  in the lock changed, and `s3tokenizer` stayed at 0.3.0. The later advisory GHSA-cx6f-vjhg-g3cc
  also affects 21.14.10. The lock now takes 21.14.13, which fixes it.
- **Still installed.** `uv sync --no-dev` leaves out only this project's own development group; it
  can't drop `pre-commit` or `virtualenv`, because `s3tokenizer` declares `pre-commit` as a runtime
  requirement. Both stay in the environment, and `virtualenv` is unused. Removing them would
  take an override that marks `pre-commit` as never installed;
  that is a change for a later release, not a release-week one.
- **Revisit.** Reassess if `s3tokenizer` drops the `pre-commit` requirement (then both packages can
  leave the environment altogether), or if a newer advisory affects the locked version.

### Verification

Clone quality is checked with every change on real models (RTX 3080): a reference recording (Kokoro
`bm_george` reading a fixed passage, imported as a consented profile), three cloned sentences per run,
scored by cosine similarity of Chatterbox voice-encoder embeddings to the reference. Unrelated Kokoro
voices score 0.59 to 0.70. The diffusers and transformers overrides were measured this way (0.915 before,
0.917 after each). The torch upgrade, on the same transformers 5.11:

| Environment        | Mean per run        | Mean (9 clips) | Perth watermark |
| ------------------ | ------------------- | -------------- | --------------- |
| torch 2.6.0+cu124  | 0.920, 0.906, 0.913 | 0.913          | Detected        |
| torch 2.11.0+cu126 | 0.907, 0.926, 0.919 | 0.917          | Detected        |

The difference is within the run-to-run spread, and speed is the same under the same GPU load (about 2.6
to 3.5 s per sentence after a 21 to 25 s first clone that includes loading the model). The CPU build
also loads, clones (0.910 on one sentence) and watermarks. `npm run test:inference` passes.

### Release cool-down

The worker lock was first resolved without `exclude-newer`, so 21 of its packages were less than 14
days old on 2026-10-19. It now uses the same cool-down as the server, and 20 of them went back
to their newest releases that are old enough (for example `certifi` 2026.10.18 → 2026.7.22).
`omegaconf` keeps 2.4.0 (2026-10-09) through an `exclude-newer-package` exception, because every older
release needs `antlr4-python3-runtime` 4.9, which ships only as an sdist and would run its `setup.py` on
install. The exception was removed on 2026-10-30, once the 14-day window covered that release.

`certifi` 2026.10.19 (uploaded 2026-10-20) fixes GHSA-6q48-6c7w-9gw2, which `pip-audit` began reporting
against 2026.7.22 on 2026-10-20 and which failed the security job for every pull request. Both Python
projects took it through a security exception (`exclude-newer-package`, cut-off 2026-10-21). Certifi is
Mozilla's CA bundle as data, with no install-time code.

`Pillow` 13.0.0 (uploaded 2026-10-16) entered the worker through the same kind of security exception
(cut-off 2026-10-17), for the [nine advisories above](#pillow-13-2026-10-20). It ships wheels, so nothing
is built on install. Dependabot uses the repository's uv settings. When the only fix is inside the
cool-down, Dependabot cannot resolve it, and a temporary exception can be reviewed manually.

Security fixes on 2026-10-30, each through the same kind of exception and each with wheels only (nothing
is built on install); Dependabot couldn't update them for the same reason:

| Package               | Lock                                                                                 | Advisories                                                         | Release    |
| --------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | ---------- |
| `filelock` 4.2.1      | server (dev: `pip-audit`'s cache) and worker (Hugging Face and torch download locks) | GHSA-v4x8-3wr5-3wq8 (high) and twelve more                         | 2026-10-17 |
| `setuptools` 84.2.0   | worker                                                                               | GHSA-xmj3-9gf7-h52w (fixed since 84.1.0; legacy wheel installs)    | 2026-10-19 |
| `virtualenv` 21.14.13 | worker (pre-commit only; never run)                                                  | GHSA-cx6f-vjhg-g3cc (high, a regression in 21.14.9)                | 2026-10-22 |
| `brotli` 1.2.1        | worker                                                                               | GHSA-9v8h-qqgm-4m35 (critical: out-of-bounds write while decoding) | 2026-10-22 |

On 2026-12-03, all six Python releases qualified under the ordinary 14-day window. Both projects
removed their package-specific cool-down exceptions and kept the same locked package versions.

`undici` 8.12.2 (2026-10-15) fixes GHSA-4w7w-5xrc-9h26, GHSA-2m5v-pch6-74hx, GHSA-qrxm-fqhp-jwvm,
GHSA-xjj6-f33q-929c and GHSA-9fm3-97px-rjf6 within the cool-down; it comes only through `jsdom` in the
web tests. Dependabot's 8.12.3 (2026-10-19) was still too new, so the npm lock takes 8.12.2.

Both Python projects use a rolling window (`exclude-newer = "14 days"`, uv 0.9.17 or newer), so a
re-lock always considers releases at least 14 days old without a date to bump. npm applies the same
rule to new resolutions through `min-release-age=14` in `.npmrc` (npm 11.10 or newer).

### Windows app (2026-10-21 review)

On December 8, 2026, the maintainer approved early qualification of the direct Windows
`serde_json` pin at 1.0.157 for [RUSTSEC-2026-0649](https://rustsec.org/advisories/RUSTSEC-2026-0649.html)
and [RUSTSEC-2026-0650](https://rustsec.org/advisories/RUSTSEC-2026-0650.html).
The exception covers this version only. Require the normal locked native build, tests and
Windows dependency audit before accepting the change.

The transitive Rust security-fix rule also applies to `pin-project-lite` 0.2.19, which
replaces the yanked 0.2.17 lock entry and fixes an
[upstream soundness issue](https://github.com/taiki-e/pin-project-lite/issues/100).
The crate registry and OSV were checked before qualification. The locked Windows
dependency audit still applies.

Everything the installer ships was checked against OSV.dev, pip-audit and npm audit, and the installed
files against their packages: every file in the 41 locked Python packages matches the SHA-256 recorded by
its hash-checked wheel, nothing outside the lock is installed (pip, which came with Python, is now
removed), and no secrets, keys or personal paths are in the install. The Python server and npm sets have no
known advisories.

- **Rust:** `tauri-plugin-updater`'s default `zip` feature compiled `zip` 4.6.1 (RUSTSEC-2026-0367,
  -0368, -0369; fixed only in zip 9). It was unreachable (zip handling runs only on archives whose
  signature already matched, and TTSNative's updates are `.exe` files), and the feature is now off, so
  zip is no longer compiled. Transitive crates follow the 14-day cool-down through
  `scripts/desktop/cargo-cooldown.mjs`, except where the newer release is a security fix (`rustls`
  0.23.46, `rustls-webpki` 0.103.16, `webpki-root-certs` 1.0.10). cargo-deny checks the Windows build in CI
  (`apps/desktop/src-tauri/deny.toml`); the remaining RustSec notices (`glib`, `proc-macro-error`,
  `zbus_names`, `zvariant`) are Linux-only and not compiled for Windows.
- **uv 0.13.4 for GHSA-hq85-5cpj-mr62 (high, published 2026-10-20; security exception approved by the
  maintainer on 2026-10-21):** uv 0.12.21's bundled root store still trusted the emSign ECC Root CA - G3
  (the same compromise certifi 2026.10.19 fixes). The shipped uv runs only when someone installs the
  optional voice-cloning engine, and package and Python downloads are pinned by hash, so a forged
  certificate could at most observe or block that download, not change it; the fix is taken anyway. uv
  0.13.4 (released 2026-10-20, the version the advisory names as patched) was inside the 14-day cool-down
  and is a minor-version upgrade of the bootstrap for every developer. Before pinning it in
  `scripts/toolchain.json`, all six official binaries were downloaded from the GitHub release and their
  SHA-256 compared with the `.sha256` files published beside them and recomputed locally (all matched).
  0.13.0's breaking changes (default Python 3.15, hashes required in constraints files, stricter tar
  extraction) do not affect the scripts here: the Python version is pinned, no constraints files are used,
  and the runtime build and clean-install check were repeated with the new version. The cool-down would
  have covered this release on 2026-11-03; nothing needs removing afterwards, since the bootstrap is a
  plain pin.
- **virtualenv (in the voice-cloning environment through pre-commit):** 21.14.5's bash `activate` script
  could run commands from an environment name (CVE-2026-113725, fixed in 21.14.7 on 2026-10-12), and
  21.14.7 was then reported for three more activation-script issues (CVE-2026-113716, -113722,
  -113724, fixed in 21.14.9). TTSNative never runs virtualenv (uv builds the environment), but the
  advisories fail the audit, so 21.14.10 (2026-10-17) comes in through a security exception
  (`exclude-newer-package`), re-locked with the same uv that wrote the lock so only virtualenv changes;
  existing installs were offered the in-place update. The worker later moved to 21.14.13 as recorded
  in [the cool-down history](#release-cool-down).
- **Licences:** see [license-inventory.md](license-inventory.md) for what the installer ships and the
  GPL/LGPL source offer.

## Scorecard vulnerabilities and optional runtimes

On December 3, 2026, [Scorecard alert #28](https://github.com/carsonmcrae/ttsnative/security/code-scanning/28)
was open on `main` at `a000645`. The [Scorecard run](https://github.com/carsonmcrae/ttsnative/actions/runs/47143276925)
uploaded one repository-level `VulnerabilitiesID` result for seven advisory IDs. The pinned action's
[policy](https://github.com/ossf/scorecard-action/blob/23f22cd43608bae7a1f1fa2603d7314dee9538a5/policies/template.yml)
requires 10/10 for that check to stop reporting. The development branch fixes
[GHSA-rrmf-rvhw-rf47](https://github.com/advisories/GHSA-rrmf-rvhw-rf47) in Chatterbox and Voice Designer
with PyTorch 2.13.0. Scorecard scans the Chatterbox `uv.lock`. Voice Designer's separate Windows manifest
was audited directly against OSV.

### Rust advisories still in the desktop lock

The [direct installer build](https://github.com/carsonmcrae/ttsnative/actions/runs/47035987919/job/144012385308)
and [Store build](https://github.com/carsonmcrae/ttsnative/actions/runs/47035987919/job/144012385245)
for the 2.5.0 candidate downloaded `chrono` but compiled none of the six affected crates. The
[Windows Cargo audit](https://github.com/carsonmcrae/ttsnative/actions/runs/47035763480/job/144011421615)
passed with no advisory ignores. The development branch still locks the same versions for these
six crates. A direct OSV query of all 494 registry packages in the development `Cargo.lock` found
the same six advisories after grouping aliases. The Linux and BSD dependency paths need their own
checks before distributing native builds.

| Advisory                                                                   | Locked crate and owner                                                                                 | Exposure and supported path                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [RUSTSEC-2026-0543](https://rustsec.org/advisories/RUSTSEC-2026-0543.html) | `chrono` 0.4.45 through optional `serde_with` 3.24.0 support in `tauri-utils` 2.10.2                   | The Windows build does not select the Chrono feature. RustSec lists all versions as unmaintained. The upstream owners can remove the optional dependency or replace it with `jiff` or `time`. Check the feature graph again if Tauri changes.                                                            |
| [RUSTSEC-2024-0429](https://rustsec.org/advisories/RUSTSEC-2024-0429.html) | `glib` 0.18.5 through the Linux/BSD GTK and WebKit paths in Tauri, Wry, Tao, menu and indicator crates | The advisory covers unsoundness in the affected GLib iterator. `glib` 0.20.0 and later are patched. Qualify the full Tauri 2.13.0 graph after its December 12 cooldown. Its upstream lock uses `glib` 0.22.11. Check every resolved path and validate windowing and desktop integration before updating. |
| [RUSTSEC-2024-0370](https://rustsec.org/advisories/RUSTSEC-2024-0370.html) | `proc-macro-error` 1.0.4 through `glib-macros` 0.18.5 and `gtk3-macros` 0.18.2                         | Unmaintained build dependency on the Linux/BSD GTK paths. RustSec lists no patched release. The macro crates in Tauri 2.13.0's upstream lock no longer require it. Verify its removal from TTSNative's lock during the same upgrade.                                                                     |
| [RUSTSEC-2026-0371](https://rustsec.org/advisories/RUSTSEC-2026-0371.html) | `zbus_names` 4.3.4 through `zbus` and `zbus_macros` 5.19.0                                             | Unmaintained D-Bus name library. It moved into `zbus` 6 as `names`. Both the opener and single-instance plugin paths must migrate.                                                                                                                                                                       |
| [RUSTSEC-2026-0370](https://rustsec.org/advisories/RUSTSEC-2026-0370.html) | `zvariant` 5.15.0 through `zbus`, `zbus_macros` and `zbus_names`                                       | Unmaintained D-Bus wire library. It moved into `zbus` 6 as `wire`. Both plugin paths must migrate.                                                                                                                                                                                                       |
| [RUSTSEC-2026-0372](https://rustsec.org/advisories/RUSTSEC-2026-0372.html) | `zvariant_derive` 5.15.0 through `zvariant`                                                            | Unmaintained build dependency for D-Bus derives. The macros moved into `zbus` 6. Both plugin paths must migrate.                                                                                                                                                                                         |

See the [current four findings and backport timeline](dependency-tracking.md#scorecard-28-on-december-27-2026)
for the December 29 recheck. The table above describes the earlier scan.

`tauri-plugin-opener` 2.7.3 brings in D-Bus on Linux/BSD. `tauri-plugin-single-instance` 2.5.5 brings it
in on Linux. Both currently require `zbus` 5.x. Follow the
[upstream migration](https://github.com/tauri-apps/plugins-workspace/issues/3716) and validate opener
behavior and single-instance forwarding after both paths can upgrade. The
[Tauri 2.13.0 upstream lock](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/Cargo.lock)
is evidence for the GTK candidate. TTSNative still needs to resolve and audit its own lock.

### Voice Designer dependencies with upstream constraints

The Windows pack installs PyTorch 2.13.0 on CUDA 12.6 and keeps TorchAudio 2.11.0. It also updates
setuptools to 84.2.0 and wheel to 0.46.3 and installs the pinned `packaging` before offline source
builds. These changes address the reported PyTorch, setuptools and wheel advisories in that pack.
On December 3, 2026, the source app installed the pack from hash-verified files on Windows and
`uv pip check` passed for all 90 packages. The RTX 3080 generated a synthetic audition, then a new
app instance generated speech using the saved voice. Both outputs passed automated WAV checks.

The published Qwen package still requires Accelerate 1.12.0 and Transformers 4.57.3. Upgrading either
beyond those pins requires a supported Qwen update or a separately qualified replacement.
[Published Qwen package](https://pypi.org/project/qwen-tts/0.1.1/) · [Accelerate advisory](https://osv.dev/vulnerability/GHSA-4j2p-28q2-5m79)

The patched Pillow 13.0.0 needs a compatible Gradio version.
Gradio 6.32.0 accepts Pillow 13 but requires Hugging Face Hub 1.16 or later, which conflicts with
Transformers 4.57.3's requirement for Hub below 1.0. The combined runtime must resolve cleanly before
changing those pins. These findings are separate from the seven in Scorecard #28.

The installed worker loads hash-verified, unsharded safetensors from fixed local paths. It disables
Hub network access and remote model code and does not start the upstream Gradio demo. These constraints
reduce exposure to the reported model-loading and image paths. The affected packages remain installed.

### Verifying closure

After the maintainer integrates the dependency fixes, check the next successful Scorecard upload on
`main` for the integrated commit. With only the PyTorch finding cleared, the six Rust advisories can
still produce `VulnerabilitiesID` and keep #28 open. Verify automatic closure only after the same
`supply-chain/local` category uploads a result without that finding. Check the analyzed commit,
category and alert instances if a clean upload leaves #28 open.

## Updating dependencies

1. Let Dependabot propose updates (or bump manually), never adopting a release younger than 14 days.
2. For Python: run
   `node scripts/uv-run.mjs --cwd apps/server lock` (and `--cwd apps/chatterbox-worker lock`), review the
   lock diff (new packages, changed sources, anything that only ships as an sdist).
3. Run `npm run check`, `npm run test:inference` and `npm run test:e2e`.
4. Run `npm run security` and `npm run licenses`; review any new install scripts with
   `npm query ':attr(scripts, [install])'` before considering them.

The root `package.json` has two npm `overrides` for peer ranges that lag behind:

- `openapi-typescript` uses the project's TypeScript.
- `eslint-plugin-jsx-a11y` uses the project's ESLint. Its latest release (6.10.2, October 2024) declares
  ESLint 9 at most, and ESLint 10 support is still an open pull request upstream (jsx-eslint/eslint-plugin-jsx-a11y#1081).
  That pull request changes no rule code, and a probe file with known violations reports the same
  accessibility and hooks errors on ESLint 9.39.5 and 10.12.0. Remove the override once a release
  declares ESLint 10.

### minimatch 11.0.9 (2026-11-17)

The former scoped override `minimatch@^10.0.0` took 11.0.9 to fix GHSA-g3hv-75wg-m249 (Dependabot #70)
and three later upstream advisories: [quadratic compilation](https://github.com/isaacs/minimatch/security/advisories/GHSA-cf2h-pxjq-68xw),
[cache growth](https://github.com/isaacs/minimatch/security/advisories/GHSA-hqmv-qgp3-jx75), and
[escaping](https://github.com/isaacs/minimatch/security/advisories/GHSA-c859-jr93-m5j4). The later
notices were not yet indexed by npm audit when this release was prepared. The minimum release that
fixes all four is 11.0.8; 11.0.9 also corrects numeric extglob matching.

The three affected copies belong to ESLint, its config-array helper and typescript-eslint. They are
development tools and are not included in the Windows runtime. Existing 3.x and 5.x users remain
unchanged, and the selected lint-file set is unchanged.

On 2026-12-03, the move to typescript-eslint 8.73.0 let all three consumers use minimatch 11 under
their own declared ranges. The scoped override was removed and the lock kept all three copies at
11.0.9. Some earlier 11.x releases satisfy those ranges, so confirm that these copies stay on
11.0.8 or later when updating the lock.
[typescript-estree 8.73.0 manifest](https://github.com/typescript-eslint/typescript-eslint/blob/v8.73.0/packages/typescript-estree/package.json)

When the override landed, the fixed releases were inside the 14-day window. Package-specific
exceptions in `.npmrc` allowed minimatch 11.0.9 (2026-11-16) and `@isaacs/nonrecursive-glob-match`
1.1.0 (2026-11-05). The exceptions were removed on 2026-12-03 after both releases qualified under
the ordinary window. Both use BlueOak-1.0.0, support the project's Node version, and have no
preinstall, install or postinstall hooks. Install scripts remain disabled, and the lock keeps
brace-expansion at the mature 5.0.12 release.

The OpenTelemetry alerts #68 and #69 are already addressed by pull request #106: both Python locks
contain opentelemetry-api 1.45.2, the patched release for GHSA-mf5v-w3w3-f6cg.

### picomatch 4.0.7 (2026-11-17 assessment)

**Update (2026-12-03).** GitHub withdrew [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
on November 18 after determining it was not a security issue. The assessment below records what
was known on November 17.

Dependabot #71 concerns [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
(CVE-2026-112366): repeated single-branch extglob patterns can cause exponential regular-expression
backtracking against crafted strings. The advisory affects every version through 4.0.7 and lists no
patched release. On this date, npm's latest release is still 4.0.7. Upstream
[pull request #254](https://github.com/micromatch/picomatch/pull/254) proposes a fix but is open,
unmerged and unpublished; it is a follow-up to track, not an available patched dependency.

The lock contains one shared picomatch 4.0.7, marked development-only, through Vite 8.3.5, Vitest
5.0.5, Knip 6.44.1 and tinyglobby 0.2.17. It is reachable during web and desktop builds, web tests and
coverage, and dependency checks. Current glob patterns come from repository configuration, source and
ignore files; application documents, recordings and API input do not enter these Node tools. The
desktop runtime assembly copies built web assets, Python packages, the optional worker project, uv,
models and native runtime files. Node and node_modules are not included in the Windows package.
The checksum-verified final CI candidate from source `3f1fb3d` was also inspected: its 6,880 ZIP
entries contain no `node.exe`, `node_modules` directory or picomatch source/package paths. Its SHA-256
is `9022d6f09e3793f93099e9a2ea9d7d7e2cdd071832950111a5a86013415457fa`.
Residual exposure is developer or CI resource exhaustion when processing malicious repository
patterns, including changes in an untrusted pull request.

GitHub automatically dismissed #71 when it was created. Dismissal is not a fix: no patched version is
recorded, and the alert's reachability analysis is disabled. Its npm/development/CWE-1333 metadata
matches GitHub's [default development-dependency auto-triage rule](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-auto-triage-rules#dismiss-low-impact-issues-for-development-scoped-dependencies)
and [published criteria](https://docs.github.com/en/code-security/reference/supply-chain-security/criteria-for-preset-rules),
although the alert API does not identify the applied rule. The normal security command's
`npm audit --omit=dev` excludes this dependency, so a passing production audit does not clear this
advisory at the time of the assessment.

## Updating a model

Model changes need a provenance review: confirm the source repository and licence, take the size and
SHA-256 from the publisher (GitHub asset digest or Hugging Face LFS `oid`) **and** from a local
download, pin the exact revision URL, then update `manifest.json` and
[model-provenance.md](model-provenance.md).
