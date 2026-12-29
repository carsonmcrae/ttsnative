# Installed Windows library-preservation trial

Choose the [trial scope](release-process.md#windows-trial-scope) before starting. Use the exact
prepared installer and its updater signature. Always use the latest public GitHub installer.
Full trials add 2.1.0 and 2.2.0 as separate sources. Keep the package bytes, Windows build, account, candidate build
provenance and raw results in a private evidence directory per trial. Use synthetic documents and
recordings throughout. See the
[data safety guide](data-safety.md#recording-an-installed-upgrade-trial) for the evidence fields.

## Focused trial

1. Use one disposable Windows account or clean VM snapshot. Populate the latest public Direct
   app as described below. Include the modern document, comment and media fixture **before**
   the initial capture. Keep the original fixture and its verified backup for reuse.
2. Upgrade with the certified installer, restart and compare the inventories. Play a sentence,
   check progress, export and exercise each changed workflow. For selection, filter the library
   and confirm a hidden book remains untouched. For proofreading, edit the second of two
   identical sentences, replay and check the downloaded text and original.
3. Restore the Complete archive to a separate clean profile. Reopen and compare the fixture,
   including history, comments and media. Preserve all nine category comparisons. Keep
   feature experiments separate from the unchanged fixture inventory.
4. Record the specific observations, hashes, scope and omitted scenarios in the
   [report](data-safety.md#recording-an-installed-upgrade-trial). Stop here for the installed
   Direct trial. If anything is uncertain or fails, block release and return to full trials.

## Set up the published app

Use a fresh Windows VirtualBox test profile and its normal per-user application folder for each
source. Attach the verified source installer and the exact prepared candidate installer as
read-only media. Record both hashes and the source installer version. After installation, record
the source installer's `DisplayVersion` from Windows and retain its installation record.

Stage Python 3.12, the two `scripts/desktop/preservation_*.py` files, and the repository's synthetic sample PDF, DOCX and EPUB under `samples`. Open the published Windows app and verify the local port in the app. Run the following inside the disposable guest from a fresh results folder. For the 2.7.0 trials use source schema 28 for published 2.6.1, 16 for 2.1.0, and 17 for 2.2.0. Avoid touching Library during the captures, and retain each failed trial separately.

```powershell
$tool = 'D:\trial'
$port = 8770
$data = "$env:LOCALAPPDATA\com.ttsnative.desktop\data"
python "$tool\preservation_fixture.py" seed --port $port --samples "$tool\samples" --source-schema 28 --output fixture.json
python "$tool\preservation_fixture.py" exercise --port $port --fixture fixture.json --output before-open.json
```

Close the app and all its workers. Check that the data folder is the one reported by Settings. Capture its SQLite integrity, foreign keys, segment relationships, per-row hashes and all files under voices, covers and exports. Confirm the expected source schema in the report. The fixture creates a finished WAV and pauses a second narration after it has saved real FLAC sentences. Keep that job paused for the comparisons.

```powershell
python "$tool\preservation_inventory.py" capture $data before.json
```

## Update and restore

Run the exact prepared direct installer over the existing app. Record the installed candidate
`DisplayVersion`, the installer hash, candidate commit and intermediate schema checkpoint. Restart
the candidate, read the original fixture, and create, verify and restore a **complete** portable
backup. Restore returns a fresh directory. Stop the app before file inventories.

```powershell
python "$tool\preservation_fixture.py" exercise --port $port --fixture fixture.json --output after-open.json
python "$tool\preservation_fixture.py" restore --port $port --fixture fixture.json --output backup.json
$copy = (Get-Content -Raw backup.json | ConvertFrom-Json).directory
python "$tool\preservation_inventory.py" capture $data after.json --baseline before.json
python "$tool\preservation_inventory.py" capture $copy restored.json --baseline before.json
python "$tool\preservation_inventory.py" compare before.json after.json restored.json
```

Activate the restored library in a **second disposable copy of the guest**. With the app closed there, move its current data directory to a new retained path, then copy the verified restore into the standard data directory. Keep the first guest intact. Open the installed candidate in the second guest and run `exercise-restored` with the same fixture file. Compare the `functionalContentSha256`, recording hash and finished WAV hash across all three `exercise` results. Open the cast, dictionary, shelf, bookmarks and saved progress from the native reader. In the second guest resume the paused job, wait for completion and open the resulting audio. Keep recordings of the actions and results as evidence.

The legacy projection uses the source's columns. Later default columns are outside that comparison. Hashes include the fixture row identities, links and values. Opening a document can change its last-opened time, which is the one excluded document column. Disposable playback cache lease keys are excluded. All stored integration configuration must survive the in-place upgrade and must be absent in the portable restore. Compare those hashes separately from portable preference hashes. Re-enter credentials on a new installation.

## Candidate features and fault recovery

Return to the first candidate guest. Run `extend --port $port --fixture fixture.json --output modern.json`. It imports an original text, edits it, anchors a private comment, uploads two different WAVs, assigns music and an effect, and selects CPU for Chatterbox where available. Run `exercise` with `--modern modern.json` to verify the modern fixture and prepare its original file for download. Capture the closed candidate as `modern-before.json` using `--modern`. Repeat the backup and restore with `--modern modern.json`, and compare the two candidate inventories with the restored one using `--modern --baseline modern-before.json` for the later captures. All source bytes, edit history, comment anchors, document download history, media metadata, assignments and audio bytes must agree. Run `exercise-restored` after the comparison. Its source download adds a new history entry to the restored library.

For full trials, run the migration-interruption, failed-launch, insufficient-space and installer-rollback scenarios in separate disposable copies of the populated source. Keep the pre-failure snapshots and post-recovery inventory and actual installed-app observations for each. The installer-rollback receipt covers an isolated library recovery through the earlier installer in this trial. Complete the release report only after the install, restart, restored activation, usability and fault-recovery checks have their own matching evidence.

## Verify the 2.6.0 update protections

The planned [2.6.0 protections](../architecture/desktop-and-releases.md#managed-recovery-roadmap)
need installed acceptance. On the managed Direct route, invoke the native install command with a
missing or invalid archive and confirm it stops. Commit changes after backup creation from the
host, another browser tab and a paired device. Verify the final recovery copy includes the saved
work or the update stops for a fresh backup. Check Writing Desk drafts before installing and before
normal exit. Verify deliberate save and recovery behavior without silent data loss.

The Direct app downloads and checks the selected update before its final backup. The native shell
requires the backend to exit successfully, then creates and verifies a new Complete archive with the
bundled runtime while the library server is offline. Verify that the app refuses to start the
installer if shutdown requires a force stop, the final archive cannot be verified, or the archive
cannot be reserved. After a failed handoff, verify that editing is available again and that earlier
usable backups remain available.

Confirm the recovery list identifies the automatic Complete archives by source version and time.
Verify and restore a listed archive separately with the app open, and locate it for offline
recovery after a failed launch. Create enough successful backups to exercise retention of the
latest three verified automatic archives. A failed backup or busy archive must leave a verified
recovery path. Compare hashes of manual, unknown and external manuscript backups across the
rotation. Check the corresponding [release requirements](release-process.md#persisted-data-and-recovery-compatibility).

For Direct and Store upgrades, repairs, uninstalls and reinstalls, check that external manuscript
protection stays in its own folder and still restores saved chapters and metadata in a compatible
profile. Record the Store's backup and delivery behavior separately. Repeat the external archive
check for supported version switches when those paths qualify.

## Verify earlier-version recovery

Use this matrix for exact Windows version pairs and channels when qualifying a managed recovery
release. Start at the 2.6.0 baseline and add eligible predecessors as they become available, up to
the two most recent eligible releases. Keep each installer and verification file in a separate
staged input. Use one disposable Windows account or VM snapshot per scenario. Pre-2.6.0 trials
are best effort and are recorded separately from qualification of the supported window.
Retain a compatible pre-upgrade copy and a newer library fixture containing newer documents,
edits, comments, voice recordings, imported originals and export files. Capture database schema,
integrity and file inventories before changing the active app. Keep the verified original libraries
outside the test target.

Record each supported source/target/channel pair and the observed result. A path available only
through an isolated library copy should be tested and recorded that way. Mark a planned but
unavailable workflow as pending or unsupported.

| Scenario                                                     | Passing observation                                                                                                                                                                                   |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Earlier version with a compatible library                    | Open, read and edit a copied library and confirm supported data survives. Compare copy and original inventories.                                                                                      |
| Incompatible or unknown schema, or absent usable backup      | The flow shows the specific restriction. The older app never opens the active newer profile. Verify a fresh isolated library when offered.                                                            |
| Older backup restore and return to current                   | Verify the backup, restore separately, open the target, then reopen the newer app with its retained data. Compare documents, comments, recordings and exports, including work saved after the backup. |
| Disk space, corrupt backup or cancelled/interrupted recovery | The flow reports the failure without installing unverified files or altering the original profile. Check staged files and retry from the supported entry point.                                       |
| Installer missing, corrupt or interrupted                    | Missing files and invalid checksums or signatures stop execution. An interrupted install leaves an independently verified way to reopen the newer library. Keep failure receipts.                     |
| Current app fails to launch                                  | Start the documented standalone or offline recovery route with the app stopped. Verify the library and retained copy before reinstalling a compatible app.                                            |
| Intentional earlier version and update checks                | Check the actual behavior in that binary. Where available, verify manual checks, the intended update deferral and safe resumption. Record any historical limits.                                      |
| Store and direct boundary                                    | Use the expected Store package identity and test the supported isolation route with copied synthetic data. Compare the Store library before and after from its original account.                      |

Record when a compatible downgrade cannot be tested because the exact target or flow is unavailable.
Verify both historical and newer user work survive a supported interruption and return. Record
the isolated fallback for channels with no qualified managed path. Source-only and simulated tests
complement installed evidence. The
[Windows version record](windows-version-compatibility.md) documents the supported combinations.

## Check the packaged app offline

Use offline sideloading to check the installed Store-format app in a separate disposable VM.
Take the candidate MSIX from the same successful preparation run as the direct installer.
Retain the unsigned Partner Center upload unchanged. Sign a copy with a temporary test
certificate that matches the package publisher, and trust only its public certificate inside
the guest. Keep the signed copy, its SHA-256 and the unsigned upload's SHA-256 with the test
results. Compare the package identity, version and payload against the upload. The only changes
should be signing metadata. [Microsoft's MSIX test-signing guide](https://learn.microsoft.com/en-us/windows/msix/package/sign-msix-package-guide)

Install the test-signed copy from read-only media with networking disconnected. Run the scenario
under the guest's local Windows account. Record whether you tested a fresh install or an upgrade,
which package was already present, the installed full package name and signature kind, and what
worked after restart. For an upgrade use the same package family and a higher version. Record
these as packaged-app checks. Keep test trust confined to the disposable guest and leave
WindowsApps ownership and permissions intact.

## Check Microsoft Store delivery after GitHub publication

After the GitHub release, public download and direct updater checks pass, use the unchanged
promoted MSIX for the maintainer's Partner Center submission. Record certification separately.
Verify the Store-delivered build after Microsoft certifies it. When an authorized limited flight
can deliver the build, test it before the public rollout. Record the installed full package name,
version and `SignatureKind=Store` in the Store evidence, together with the acquisition method
and functional checks. [Microsoft Store package signing](https://learn.microsoft.com/en-us/windows/apps/publish/get-started)

If the supported Store route provides a signed MSIX archive, retain it with its acquisition
record and check it against the exact unsigned upload. After installing the Store-signed build,
run the standalone verifier on Windows 11 with the Windows SDK and PowerShell 7:

```powershell
node scripts/release/store-artifact.mjs 'D:\Candidate\TTSNative-X.Y.Z.msix' 'D:\Candidate\Store-signed.msix' > store-signing.json
```

This receipt records signature verification, installed package identity, and matching manifest,
block map, signing files and application payload. Keep it with the Store trial. Record the
observed installed version and signing provenance for Store installs that lack a retained archive.
