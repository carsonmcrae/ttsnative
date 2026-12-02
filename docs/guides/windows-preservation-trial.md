# Installed Windows library-preservation trial

Run one trial for each source package and channel in the [data safety guide](data-safety.md#recording-an-installed-upgrade-trial). Keep the package bytes, Windows build, account, candidate build provenance and all raw results in a private evidence directory per trial. All documents and recordings in this procedure are synthetic.

## Set up the published app

Use a fresh Windows VirtualBox test profile and its normal per-user application folder. Attach the exact source and candidate packages as read-only media or acquire the public Store source through the Store. A Partner Center submission without an AppxSignature is build provenance. Record the package family and signed Store version actually installed. Hash both package files used in a sideload and retain the signing provenance. For an online Store installation, save the output of `Get-AppxPackage -Name CarsonMcRae.TTSNative | Select-Object PackageFullName, SignatureKind` from the source guest before updating. Record those exact values as `sourcePackageFullName` and `sourceSignatureKind`. Require the expected public package identity and `Store` signature. Save the acquisition record and the current official catalog response for that full name. Set `sourceAcquisition` to `microsoft-store` and `sourceCatalogSha256` to the catalog’s package digest. If the source archive was retained, independently hash its bytes for `sourcePackageSha256`. Omit that field when the Store installed the package without leaving a readable archive. Record NSIS DisplayVersion for both direct-install endpoints.

Stage Python 3.12, the two `scripts/desktop/preservation_*.py` files, and the repository's synthetic sample PDF, DOCX and EPUB under `samples`. Open the published Windows app and verify the local port in the app. Run the following inside the disposable guest from a fresh results folder. Substitute the correct port and published schema (16, 17 or 20). Avoid touching Library during the captures, and retain each failed trial separately.

```powershell
$tool = 'D:\trial'
$port = 8770
$data = "$env:LOCALAPPDATA\com.ttsnative.desktop\data"
python "$tool\preservation_fixture.py" seed --port $port --samples "$tool\samples" --source-schema 20 --output fixture.json
python "$tool\preservation_fixture.py" exercise --port $port --fixture fixture.json --output before-open.json
```

Close the app and all its workers. Check that the data folder is the one reported by Settings. Capture its SQLite integrity, foreign keys, segment relationships, per-row hashes and all files under voices, covers and exports. Confirm the expected source schema in the report. The fixture creates a finished WAV and pauses a second narration after it has saved real FLAC sentences. Keep that job paused for the comparisons.

```powershell
python "$tool\preservation_inventory.py" capture $data before.json
```

## Update and restore

Apply the candidate using the supported channel without uninstalling. For a signed public in-app update, record the offer and consent before installation, then observe automatic reopening. For a direct installer, install over the existing app. For MSIX use the same package family and a higher version. Record the actual acquisition and update mechanisms, source evidence, candidate package hash, versions, candidate commit and intermediate schema checkpoint. Restart the candidate, read the original fixture, and create, verify and restore a **complete** portable backup. The restore command returns a fresh directory. Stop the app before file inventories.

The Store signing receipt binds the trusted signed archive to its actual installed package. The
verifier reads the installed manifest, block map, signature, and mapped payload. A missing or
unreadable file blocks certification. Use a disposable test environment with existing read access.
Leave WindowsApps ownership, permissions, and signing trust intact.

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

Run the migration-interruption, failed-launch, insufficient-space and installer-rollback scenarios in separate disposable copies of the populated source. Keep the pre-failure snapshots and post-recovery inventory and actual installed-app observations for each. The fixture commands report data observations. Complete the release report only after the install, restart, restored activation, usability and fault-recovery checks have their own matching evidence.
