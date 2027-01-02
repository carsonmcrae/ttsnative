# Release process

TTSNative follows [Semantic Versioning](https://semver.org/): **major** for changes that break data,
setup or behaviour people rely on, **minor** for anything new, **patch** for fixes, security fixes and
maintenance. The design behind this guide is in
[desktop-and-releases.md](../architecture/desktop-and-releases.md) (ADR-19 to ADR-21).

For each release, list any fixed TTSNative runtime vulnerability that already has a public CVE or
equivalent advisory ID. Include the identifier, a link to the public advisory, and the affected
versions in the change file so the generated release notes carry them. Coordinate disclosure through
the [security policy](../../SECURITY.md) for reports that are still private.

## The flow

For a reusable branch-to-production checklist with evidence fields and owner approval points, see
the [branch closeout and release rollout guide](release-rollout.md).

1. Development happens on a branch.
2. The pull request adds a **change file** (`npm run change -- minor`) that declares its bump and its
   notes: plain-language entries for users, technical ones for developers. See
   [.changes/README.md](../../.changes/README.md). Nobody edits version numbers or `CHANGELOG.md`.
3. CI checks the change file, the version, the code and, for app changes, builds and smoke-tests the
   Windows installer (an artifact for testing; nothing is published).
4. The pull request is reviewed and merged. Each CI run on `main` shows the next version in its summary
   (`npm run release:status` shows it locally).
5. **Preparing a release** (when you decide to ship):

   ```bash
   git switch main && git pull --tags && git switch -c release/next
   npm run release:prepare
   ```

   This sets the next version in every version file, adds the dated `CHANGELOG.md` entry, drafts
   `docs/releases/X.Y.Z.md` and deletes the consumed change files. Rewrite the draft's summary in two or
   three plain sentences, check every line against what really shipped, delete the draft line, rename
   the branch to `release/vX.Y.Z`, then commit and open a pull request. CI refuses the release pull
   request unless the version is exactly the one the change files lead to, the notes are finished, and
   the version was never used.

6. Merge the release pull request. With the maintainer's approval, create and push a lightweight
   `vX.Y.Z-candidate.N` tag on its main commit. Dispatch preparation by that protected tag, then
   approve the required `release` environment review. From that exact commit the run builds the
   direct Windows installer and its updater signature, and the unsigned MSIX for Partner Center.
   Download `candidate-direct-<attempt>` and `candidate-store-<attempt>` from the same successful
   run. Preparation hashes and attests the packages. It leaves publication and Store submission
   for later steps.

   If either Windows job fails, rerun all jobs or start a fresh preparation. Record both packages
   from the same successful attempt.

   ```bash
   git tag vX.Y.Z-candidate.1 <prepared-commit>
   git push origin vX.Y.Z-candidate.1
   gh workflow run release.yml --ref vX.Y.Z-candidate.1 -f prepare_only=true
   ```

7. [Choose the Windows trial scope](#windows-trial-scope) and run the
   [installed trials](windows-preservation-trial.md) with the exact prepared Direct installer.
   Always reopen the upgraded library and a separately restored backup. Record the candidate
   commit, tag, run ID, attempt and artifact hashes in
   `docs/readiness/X.Y.Z/` using the [data safety evidence format](data-safety.md#recording-an-installed-upgrade-trial).
   Keep any offline MSIX sideload results in the packaged-app test record. Merge the readiness
   evidence by itself, with every change after the candidate under `docs/readiness/X.Y.Z/`. A change
   to the code, release notes or build inputs requires a new candidate.
   For 2.6.0, also check the [planned updater and backup protections](../architecture/desktop-and-releases.md#managed-recovery-roadmap)
   in the integrated Direct and Store trials. Standalone version switching has its own later qualification.
8. **Publishing** requires the maintainer's explicit approval. Tag the commit with the reviewed
   evidence, then push the tag.

   ```bash
   git switch main && git pull
   git tag -a vX.Y.Z -m "TTSNative X.Y.Z"
   git push origin vX.Y.Z
   ```

9. The [Release workflow](../../.github/workflows/release.yml) verifies the tag and readiness,
   including the eligibility and results of the installed trials. It checks the candidate run's provenance, both
   packages' hashes, the direct installer update signature, and the unsigned MSIX's production Store
   identity. It promotes the exact Windows artifacts without rebuilding them, builds the source and
   web archives, verifies the attached files, and publishes the GitHub release. The notes become
   the release description.
10. ttsnative.com rebuilds with the new installer and release notes. Verify the public direct
    download and the in-app signed update from the previous published Windows installer. Confirm
    that the update reopens TTSNative and preserves the trial library. Verify the earlier installers,
    checksums and notes shown by the [Windows download page](https://ttsnative.com/download/) against
    the [retention policy](#windows-installer-retention).
11. Once the direct release and website are verified, the maintainer can submit the unchanged MSIX
    from `ttsnative-store-package-<attempt>` to Partner Center. Microsoft certifies and signs the
    package for Store delivery. Record Microsoft certification and verify the delivered Store build
    separately. When a limited Store flight is approved and available, use it to test delivery
    before a broad rollout. See the [Store checks](windows-preservation-trial.md#check-microsoft-store-delivery-after-github-publication).

If a GitHub artifact or upload check fails, the public release is held. Fix the cause and dispatch Release
again for the same tag to resume the draft. Leave the prepare option off. If the certified Actions
artifacts expired before tagging, repeat preparation and certification. Once a final tag exists,
expired evidence requires a new version rather than moving the tag. If publication succeeded and
only the site refresh failed, rerun the Pages workflow. A published version is never replaced or
reused, and tags matching `v*` are protected.

## Merge checks and release time

For an ordinary feature PR, start with [which checks block a merge](merge-and-release-checks.md).
That guide includes measured timings and the order for running independent checks in parallel.

## Windows trial scope

Use the risk of the **whole release since the last published tag**. A small feature can ship
in a minor release. A patch to the updater requires full testing. Run `npm run release:status`
on the committed candidate with release tags available. The gate repeats the comparison at
publication, using the candidate commit named in the evidence.

| Scope              | When to use it                                                                                              | Installed Windows work                                                                                                                                               |
| ------------------ | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No Windows release | Only documentation, site content or test changes with no Windows package to ship                            | Run applicable checks and preview the affected pages. No installer trial.                                                                                            |
| Focused            | Small, reviewed reader, library, appearance, Help or shared control changes that pass every condition below | One upgrade from the latest public Direct installer, restart, exercise changed workflows, verify a Complete backup and reopen it in a clean, isolated profile.       |
| Full (default)     | All other candidates, including ambiguous risk, failed checks or missing history                            | Latest Direct, 2.1.0 and 2.2.0 upgrades with separate restores and fault trials, plus the [Windows checklist](windows-app-testing.md#manual-checks-for-full-trials). |

For a focused release the maintainer reviews the actual behavior and records the reason and
observed feature check in the [preservation report](data-safety.md#recording-an-installed-upgrade-trial).
Use full trials for a major release, a substantial new workflow, or any change to saved data,
backup or recovery, security or permissions, installation, update, startup, the desktop bridge,
the server, engine runtimes, dependencies, packaging or release automation. If an installed
check fails, stop, investigate and qualify the corrected candidate in full.

The [scope check](../../scripts/release/trial-scope.mjs) also requires an unchanged schema and a
full trial in one of the last two releases. From the 2.9.0 baseline onward the gate reads the
source schema from the original release tag and matches the installer digest against GitHub.
Fetch release tags before checking. The gate allows up to 12 production UI files and 500 lines
added plus removed in total under `apps/web/src/components/ui`, `styles` and
`features/{reader,library,appearance,help}`. It ignores test files there, documentation, site,
standalone mobile code, change notes, end-to-end tests and exact version-only preparation edits.
Anything outside the allowlist requires full trials. These limits bound the review. A change
under the limits can still be high risk. After two focused releases, refresh all three baselines.

Use a disposable Windows account or revertible VM snapshot with synthetic data. A focused
trial skips the two legacy installations, forced faults, rollback rehearsal and unrelated
manual feature tours. Keep the automated migration and failure tests, all CI and security
gates, artifact verification, applicable Store and device checks, required acceptance items,
maintainer approvals and post-publication signed update check. Record only paths exercised on
this candidate. Do not copy earlier results forward as a new verification.

## Readiness gate

Pull requests passing one by one doesn't prove the combined `main` works, so from 2.2.0 the Release
workflow refuses a tag whose commit hasn't passed its own gate (`npm run release:gate -- X.Y.Z` shows the
same result locally before you tag):

| Requirement                                                                      | Evidence the gate reads                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every change declared its effect on each surface; surfaces and docs were updated | The change files' surface declarations, checked against each pull request (`check-changes.mjs`)                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Version, change files and finished notes agree                                   | `check-version.mjs`, `check-changes.mjs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Tests, 100 % coverage, no duplication, security audits, the website build        | The **CI** workflow passed on the release commit                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| The installer is built from these assets and works once installed                | The **Desktop** workflow passed on the commit: smoke test (the same web build at every page), persistence, update path                                                                                                                                                                                                                                                                                                                                                                                              |
| Static analysis                                                                  | The **CodeQL** workflow passed on the commit                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Real voices and the browser journeys (desktop and phone sizes)                   | The **Inference & E2E** workflow passed on the commit: run it by hand (**Actions → Inference & E2E → Run workflow** on `main`)                                                                                                                                                                                                                                                                                                                                                                                      |
| Data Preservation & Recovery (after 2.4.0)                                       | A hash-verified installed upgrade from the latest public Direct release with independent restore, plus separate 2.1.0 and 2.2.0 trials and forced failures unless the [focused criteria](#windows-trial-scope) pass. Both prepared Windows packages must match their hashes and provenance. See the [evidence format](data-safety.md#recording-an-installed-upgrade-trial).                                                                                                                                         |
| SonarQube's quality gate, at the project's policy (optional)                     | Not required: run SonarQube when you choose. When `docs/readiness/X.Y.Z/quality.json` exists (written by `npm run sonar:evidence` after a local scan of that commit), the gate shows whether it passed and meets the project's policy (100 % line and branch coverage, no duplication, no bug, vulnerability or code smell and no unreviewed hotspot, whatever the server's gate allows; `npm run sonar:gate` sets the server's gate to the same policy), marked `!` when it doesn't, and never fails because of it |
| The previous release is published from its release commit                        | GitHub: `vP` (the previous version in `docs/releases/`) is a published, non-draft release whose tag's commit has version P in its version files and no pending change file, so a tag on `main` by mistake is caught                                                                                                                                                                                                                                                                                                 |
| The previous gated release was checked after publishing                          | The previous version's `acceptance.md`: every item under **After publishing** ticked with "verified:" (or, if not required, waived with a reason)                                                                                                                                                                                                                                                                                                                                                                   |
| Checks before release done; checks after publishing not marked; no open blocker  | `docs/readiness/X.Y.Z/acceptance.md`: every item under **Before release** ticked `- [x] … — verified: <date, machine, what you saw>`, or `- [~] … — waived: <reason>` unless marked **(required)**; nothing marked under **After publishing**; every **Blocker** ticked with "verified:"                                                                                                                                                                                                                            |

A workflow cancelled by a later merge counts as not passed: run it again on that commit. Ticking the
acceptance list, or recording an optional SonarQube result, in a follow-up commit is fine: the gate accepts
SonarQube evidence for a commit that differs from the release commit only under `docs/readiness/X.Y.Z/`.

**Before and after publishing.** Some checks can only happen once a release exists: the real signed
update from the previous version (the app only updates from a published GitHub release), the download
link and the website. They sit under **After publishing**, which the gate requires to be listed and
unmarked when it judges the tag, so they can't be ticked early, and the next version's gate requires them
done, so they can't be skipped. Do them within an hour of publishing. If a required one fails, mark the
GitHub release as a pre-release (`releases/latest` then points back at the previous version, so no app is
offered it) and fix forward with a patch version; never move or reuse a tag.

Record packaged-app checks and Microsoft certification in the Store trial record. Use **After
publishing** for the GitHub download, direct updater and website checks.

### Book catalog downloads

Windows downloads the exact EPUB described by the installed catalog. The original catalog still uses
`v2.3.0`. When an edition needs a new download location, pin it to a protected version or catalog
tag in this repository and keep older tags for existing installations.

For the World English Bible, the maintainer creates and pushes `v2.6.0-books.1` on the post-merge
`main` commit that includes the matching `apps/server/src/ltts/library/works/world-english-bible.epub`.
Make the catalog tag available before the Windows candidate download test. The existing `v*` rules
protect it from update and deletion. Its suffix keeps it outside the app-release workflow's tag trigger.
When the EPUB bytes change, give the new catalog edition its own tag and retain the previous edition.

Run the following after the catalog tag is public and before accepting the packaged download.
The production release workflow repeats this check before it publishes. It uses real requests and
the same byte-size and SHA-256 verification as the app. Ordinary automated tests use local fixtures.

```bash
node scripts/uv-run.mjs --cwd apps/server run --frozen python -I ../../scripts/library/verify_downloads.py
```

Record the installed-app checks alongside the [included-books acceptance checklist](../readiness/2.6.0/included-books/README.md).

### A pull request lands after the release branch was cut

Its change file is still pending on `main` when the release pull request merges, so its change would
be missing from the notes and the tag would be refused (the workflow requires no pending change file).
While the version has no tag, fold it in rather than preparing another version:

```bash
git switch main && git pull --tags && git switch -c release/vX.Y.Z-amend
npm run release:amend
```

This adds the change files' entries to the end of the matching sections of `docs/releases/X.Y.Z.md`
and of the `[X.Y.Z]` entry in `CHANGELOG.md`, deletes them, and leaves the version and date alone. Read
the added lines (they were written for a change file and may need a word), commit and open a pull
request; CI checks it as an amendment: the same version, no change file left, that version's notes and
entry in place. Merge it before tagging. Once the tag exists, a change file belongs to the next version
instead (`release:prepare`).

## One-time setup before the first Windows release

These need the repository owner; none of them is in the repository.

1. **Updater signing key.** A key pair was generated for this project on the maintainer's computer, in
   a folder outside the repository (`updater.key`, one line of base64 as Tauri writes it, with its
   password in `updater.key.password`); its public key is already in
   `apps/desktop/src-tauri/tauri.conf.json`, and the key id in both matches. Do not regenerate or rotate
   it without a reason (step 3 says when). _If you'd rather create your own key_, run
   `npx tauri signer generate -w <path>` and replace `plugins.updater.pubkey` before the first release;
   after that, the key can never change without breaking updates for installed copies.
2. **The `release` environment, step by step** (GitHub → the repository → Settings → Environments):
   1. **New environment**, name `release` (exactly; the workflow names it).
   2. **Deployment protection rules → Required reviewers:** tick it and add yourself. Leave **Prevent
      self-review** unticked, otherwise the only reviewer could never approve their own release. One
      approval is enough; up to six reviewers may be listed. Leave the wait timer at 0.
   3. **Deployment branches and tags → Selected branches and tags → Add deployment branch or tag rule →
      Tag → `v*`.** Only protected version and candidate tags use the environment. A branch build
      cannot reach the key. The environment rule controls which ref may use the environment. The
      separate active **Protect release tags** ruleset covers `refs/tags/v*` and restricts updates and
      deletion. Candidate preparation checks the tag’s protection as well as the environment review.
   4. **Environment secrets → Add secret:** `TAURI_SIGNING_PRIVATE_KEY` with the whole contents of
      `updater.key` (paste from the file; never from a terminal that echoes it), then
      `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` with the password. Secrets are write-only afterwards.
   5. Check the result: the environment page shows "Required reviewers: 1" and the tag rule. The
      release workflow verifies this itself and **fails closed** before anything is built: it stops if
      the environment is missing or has no required reviewer, if either secret is empty, if the test
      hooks would be compiled in, and if the installer's signature does not verify against the key in the
      app. The GitHub Release stays a draft until the required assets have been uploaded and checked.
3. **Back the key up and know how to recover.** Every update an installed copy accepts must carry a
   signature from this key; the public half is compiled into the app.
   - Keep the key file and its password as two entries in your password manager, and a second copy
     somewhere offline (an encrypted drive). GitHub's environment secret is write-only and is not a
     backup. Keep the password apart from the key.
   - Check a backup before trusting it, without the key ever appearing on screen or in a history file.
     In a fresh PowerShell window, from the repository, with `$keys` set to the folder holding the key:
     ```powershell
     $env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content -Raw "$keys\updater.key").Trim()
     $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = (Get-Content -Raw "$keys\updater.key.password").Trim()
     Set-Content -Path "$env:TEMP\sign-check.txt" -Value "sign check"
     npx tauri signer sign "$env:TEMP\sign-check.txt"
     node scripts/release/verify-update-signature.mjs "$env:TEMP\sign-check.txt"
     Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY, Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD
     ```
     The signer prints only the signature; the verify script must say the signature matches the key in
     the app. Close that window afterwards (the variables live only in it).
   - **If the key is lost:** generate a new pair, replace `plugins.updater.pubkey`, and ship the next
     version. Installed copies refuse updates signed with the new key (they show that the update couldn't
     be verified), so that release's notes and the website must tell people to download the installer
     once from ttsnative.com/download; the update check in the app then works again from the new version.
   - **If the key leaks:** treat it as lost, rotate it the same way at once, and replace the GitHub
     secret. A leaked key alone cannot push an update to anyone: the app only takes updates from this
     repository's latest release, so keep the repository itself protected (two-factor authentication,
     the rulesets on `main` and on `v*` tags, required review of the `release` environment).
   - Never paste the key into a terminal that is being recorded, a chat, an issue, a script in the
     repository or a CI log; the workflow passes it only through the environment secret.
4. **Windows code signing (Authenticode), when you're ready.** Without it, SmartScreen warns on download
   and first run. Options in 2026:
   - **Azure Artifact Signing** (formerly Trusted Signing): about $10 a month; individuals in the US
     and Canada can verify their identity; no hardware token. Install its signing tool in the
     release job, set the repository variable `TTSNATIVE_WINDOWS_SIGN_COMMAND` to the tool's command
     with `%1` for the file (for example
     `artifact-signing-cli -e https://wus2.codesigning.azure.net -a <account> -c <profile> -d TTSNative %1`)
     and add `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` and `AZURE_TENANT_ID` to the `release` environment.
   - **SignPath Foundation**: free for open-source projects that meet its conditions; the publisher
     shown is "SignPath Foundation".
   - **OV/EV certificates** from a CA: the key must live on a hardware token or cloud HSM; reputation
     with SmartScreen still builds over time.

   The build signs the app, the server's executables and the installer before the updater signature
   is computed. Until then the website's install steps explain the SmartScreen warning.

## Website changes for a version that isn't out yet

ttsnative.com is rebuilt from `main` on every push, so the site must never describe what the released
app can't do yet. Put a new feature card, paragraph or screenshot caption inside
`<!-- if:released-X.Y.Z --> … <!-- /if:released-X.Y.Z -->` in `site/index.html` (X.Y.Z being the version
whose notes will carry it, usually the next release from `npm run release:status`). The build keeps the
block only once GitHub lists that version as a published release, and drops it until then; a local
build (`npm run site:build` without `--releases github`) shows it, so you can check the layout. Nothing
needs doing on release day: the Pages refresh after the release makes the blocks appear.

## Changes that predate change files

Everything merged after 2.0.0 and before change files existed is described for developers under
`[Unreleased]` in `CHANGELOG.md` and for users in `.changes/merged-since-2.0.0.md`; the next
`release:prepare` folds both into that release. Branches started before change files existed should
move any lines they added under `[Unreleased]` into a change file (user entries plus Technical).

## Windows installer retention

Keep the exact certified `TTSNative-Setup-<version>.exe`, `SHA256SUMS.txt`, updater signature,
release notes and published provenance on each version's tagged GitHub Release. The Windows
download page shows at least the three newest eligible stable installers when three exist. The
current release leads when its installer is available, and the next eligible release fills each
gap. The page links to the complete [GitHub release archive](https://github.com/carsonmcrae/ttsnative/releases).
Keep earlier release assets on their own tags when they rotate off the page. GitHub Actions
artifacts are temporary build records.

The website's installer eligibility is based on publication and withdrawal. The
[Windows compatibility record](windows-version-compatibility.md) tracks managed recovery eligibility
separately for exact installed versions and channels. Verified historical installers can remain
available through the website and archive even when managed recovery support is unknown.

An eligible installer is a reachable official EXE with a GitHub SHA-256 digest on the matching
stable tag. Website builds check release metadata and reachability without fetching the installer
body. For release acceptance, compare the SHA-256 of the actual downloaded installer with both
`SHA256SUMS.txt` and the certified candidate hash. Verify the matching detached updater signature
with the release public key and retain the attestation. A GitHub metadata digest and a successful
link probe do not establish that a downloaded copy passed either check.

Run the verifier against the downloaded EXE, its matching `.sig`, and the checksum manifest from
the same release. Compare the resulting SHA-256 with the candidate record and verify provenance
with `gh attestation verify <installer> --repo carsonmcrae/ttsnative`.

```sh
node scripts/release/verify-update-signature.mjs <installer> <installer.sig> SHA256SUMS.txt
```

Preserve the original published bytes and issue a new release for fixes. Withdraw an installer
only for a documented security or legal reason. The maintainer marks the affected release as a
pre-release, records the withdrawal and any public advisory in the release notes, rebuilds the
website, and checks the download and updater routes. If necessary, retire the affected binary
through GitHub's release controls. Preserve the tagged record and corresponding source to the extent
permitted by the withdrawal. [Security policy](../../SECURITY.md)

## Persisted data and recovery compatibility

For releases that change stored user data, preferences, documents, backups, voices or existing
functionality, document which versions can read, edit and migrate each affected format. Update the
[Windows version record](windows-version-compatibility.md) and release notes. Name specific fields,
features and associated files that an older app cannot read or would discard on save. Record
export or transfer options and whether a tested reverse migration can preserve all the affected
data. Treat an unverified version pair as unknown.

Use 2.6.0 as the baseline for persisted-data protection and future managed recovery compatibility.
Preserve installed forward upgrades from supported source versions, including supported legacy
upgrades. Use the [Windows trial scope](#windows-trial-scope) to choose the installed sources
and failure checks for this candidate. For example, the 2.9.0 Direct source has schema 28.
Record only `[28]` if the installed candidate also uses schema 28. Qualify the standalone
version-switching coordinator in a later release on its own installed evidence.

Before building a candidate, check the previous Direct release against its preservation report.
Keep the [compatibility record](windows-version-compatibility.md) current with installed evidence.
The [preservation validator](../../scripts/release/data-preservation.mjs) reads new baselines
from tagged reports automatically. If a report is missing or its installer digest disagrees
with GitHub, stop and reconcile the release evidence before proceeding.

For 2.13.0, verify that a large EPUB can be skipped, imported in full or saved as a selection.
Reopen the selection, check reading order and compare the original download to the full source.
Keep the existing library, Complete backup and external manuscript recovery checks. Older readers
may refuse a new import or an edit above their text limit.

For 2.12.0, run the full Direct trials from 2.11.0, 2.1.0 and 2.2.0. In the installed and
independently restored libraries, check that a paused export resumes with its saved sentences
and a fresh timer. Verify that hard returns keep their narration boundaries, paragraph settings
and attached comments. Compare the saved spelling and exact sounds for a 2.11.0 pronunciation.
See [export timing and reading layout](windows-version-compatibility.md#export-timing-and-reading-layout-2120).

Qualify managed recovery for exact supported version pairs and channels starting at 2.6.0. Add
each eligible predecessor as supported releases become available until the window contains the
candidate and its two newest eligible predecessors. Document any gaps for security withdrawal,
unsupported channels or inconclusive compatibility. Treat recovery for versions before 2.6.0 as
best effort. Preserve reports of what earlier versions do in the lab and keep their known safe
isolation instructions. Historical managed recovery trials are optional for release readiness.

Before an incompatible migration, verify a recoverable copy that includes the required originals,
recordings, edits and export files. Document available-space needs, compatible restore formats,
the recovery steps when the app cannot open and whether the user can retain an earlier version.
The 2.6.0 [protection plan](../architecture/desktop-and-releases.md#managed-recovery-roadmap)
requires the managed Direct update boundary to enforce verification and protect writes and unsaved
drafts through installation. Verify that a missing, failed or superseded backup blocks the managed
update and that an ordinary application exit accounts for unsaved Writing Desk work.

For the planned automatic retention, keep the latest three verified pre-update **Complete** archives
per library when three exist. Rotate only known managed Direct copies after another archive verifies.
Defer removal when a managed archive is busy or removal fails. Preserve manual backups, archives of
unknown origin, the last known-good copy and external manuscript protection. In the existing
**Backup & recovery** list, identify automatic archives with their source app version and timestamp.
Use the existing verification, download and staged restore actions. Verify selection and recovery
on the installed candidate before describing this behavior as supported.

Use automated migration, format, corruption and interruption tests for the changed boundaries.
Run each claimed forward upgrade and managed recovery path on the exact installed Windows candidate
with disposable profiles and synthetic fixtures. Record the tested installer hashes, library and
backup schema, observed results and any unavailable paths. For a supported earlier installation,
verify return to the newer library and preservation of the work in both profiles.
For an unsupported rollback, document the verified recovery alternative and leave unpublished or
untested paths unavailable. [Windows trial procedure](windows-preservation-trial.md#verify-earlier-version-recovery)

For the first release with automatic manuscript protection, verify first-launch creation of the
external folder and protection of an existing draft on the current candidate. Include a synthetic
archive and its SHA-256 in the Direct and Store upgrade, repair, uninstall and reinstall trials.
Compare it after application data erasure and each supported version switch as well. Restore it
with a compatible new profile and compare the saved text, chapter order and metadata.
[Manuscript protection contract](data-safety.md#automatic-manuscript-protection)

For the first release with custom writing models, include a disposable local endpoint and synthetic
API key in the candidate recovery trials. Check that a forward upgrade keeps the previous native
model selection. On a compatible copied library, check that 2.5.0 can still open and change that
native selection with the new custom preference row present. Verify that restoring a checkpoint or
portable backup to a fresh profile requires entering and testing the endpoint again and that the
original profile retains its connection. Record these results with the exact installed versions.
Also test **Clear saved key** and **Disconnect** on the disposable profile. Check that the former
keeps the endpoint and model while clearing the key, the latter removes the connection, and neither
sends a test request. A fresh profile restored from backup should require configuring the endpoint,
entering the key if required, and verifying again before making a writing request.
The [2.6.0 assistant and automation checklist](../readiness/2.6.0/assistant-automation.md) assigns
the installed and integrated checks to Active Development.

## Historical releases

`docs/releases/1.0.0.md` and `2.0.0.md` hold plain-language notes for the two earlier releases (both
published under the name Local TTS); they appear in the app and on the website. Their GitHub Release
descriptions were left as they are. To replace them with the plain-language notes, keeping the
original text below, run (after reviewing the files in `docs/releases/github/`):

```bash
gh release edit v2.0.0 --notes-file docs/releases/github/v2.0.0.md
gh release edit v1.0.0 --notes-file docs/releases/github/v1.0.0.md
```

## Licences and the source offer

The installer ships the licences it owes (`scripts/desktop/notices.mjs` writes
`THIRD-PARTY-NOTICES.txt`; the build fails when a Python package has no licence). It also includes GPL
and LGPL code (espeak-ng, libsndfile, LAME, mpg123, GNU libiconv), so every release
attaches their corresponding source, `ttsnative-X.Y.Z-third-party-sources.tar.gz`, built from the
archives pinned in `apps/desktop/third-party-sources.json`.

- **When a dependency update changes one of those packages** (espeakng-loader, soundfile, lxml), `npm run test:scripts` fails until the manifest is updated: find the source of the exact
  binaries the new version ships, add or replace its entries with their size and SHA-256, and update
  the `for` versions.
- **When the release fails with a size or SHA-256 mismatch**, an upstream archive changed (GitHub can
  regenerate its tag and commit archives). Download it again, check that its extracted contents match
  the old archive, then update the size and hash in the manifest. Never skip the check.
- **Never delete a release or its `ttsnative-X.Y.Z-third-party-sources.tar.gz`:** the installer's
  written offer promises that source for at least three years after someone received the installer.

## Testing a Windows build

Every pull request that changes the app runs the **Desktop** workflow: download the
`ttsnative-windows-installer` artifact from the run to test the installer by hand. To build locally you
need Rust (the version in `apps/desktop/src-tauri/rust-toolchain.toml`) and the Visual Studio C++ build
tools, then `npm run desktop:build` (the installer lands in `dist/desktop/`). Such builds are labelled
as development builds in Settings → About and can't be offered as updates. Apply the
[Windows trial scope](#windows-trial-scope) to the manual checklist in
[windows-app-testing.md](windows-app-testing.md).

## Clean-install check (source)

This proves the developer quick start works on a machine with nothing but Node.js and Git. It uses a new
folder, empty npm and uv caches, the checksum-pinned uv download (not a uv already on `PATH`) and uv's own
Python (not one already installed), on ports that don't clash with a running copy:

```bash
export npm_config_cache="$PWD/npm-cache" UV_CACHE_DIR="$PWD/uv-cache" LTTS_UV_PINNED_ONLY=1 UV_PYTHON_PREFERENCE=only-managed LTTS_NO_OPEN=1 LTTS_API_PORT=8781 LTTS_WEB_PORT=5181
```

```bash
git clone --branch <branch> --depth 1 https://github.com/carsonmcrae/ttsnative.git && cd ttsnative && npm install && npm run dev
```

Then, in the browser at `http://127.0.0.1:5181`, choose a voice, upload a document, play past the first
sentence and export an MP3, and check that the file plays.

**Last run (2026-10-20, Windows 11, Node 24.19):** 81 seconds from clone to a running app. `npm install`
took 38 s; the first `npm run dev` downloaded and verified uv 0.12.21, installed Python 3.12.14 and the
locked dependencies, downloaded and verified the Kokoro model, and started the app. Voice choice, PDF
upload, speech, playback and MP3 export all worked. No other software was needed: MP3 export uses the
bundled libsndfile, not FFmpeg. Not yet repeated on macOS or Linux, where the server's unit tests run in CI.

## Demo and showcase videos

When the UI changes noticeably, regenerate the videos in `docs/media` (FFmpeg and the installed models
are required; see [docs/media/README.md](../media/README.md)):

```bash
npm run media:demo
npm run media:promo
```

The v1 Gradio prototype is tagged `v1.0.0` (commit `1452251`).
