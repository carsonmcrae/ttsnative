# Data safety, backup and recovery

Open **Settings → Backup & recovery** on the computer running TTSNative. Storage also links to this page. **Create database checkpoint** saves a dated copy of the library database and tests reading it back. Select **Verify** to recheck a saved copy. **Restore to a new folder** writes another checked copy and shows its location. Your open library keeps its newer activity. A phone can use the library while its owner manages recovery on the host.

The database contains private reading material. Keep the recovery folder under your account and use an encrypted drive for off-device backups. The checkpoint format has checksums for damage detection. Anyone with access to a checkpoint can read it or replace its contents and manifest. Checkpoints are local and unencrypted.

![Settings showing a verified synthetic checkpoint, its date, size, schema and recovery controls](../media/backup-recovery.png)

[Watch the 11-second Settings demonstration](../media/backup-recovery.mp4) · [Read the timed captions](../media/backup-recovery.vtt). The recording creates a checkpoint, verifies it and restores it to a separate folder. Local filesystem paths are blurred for privacy.

## Automatic manuscript protection

TTSNative automatically backs up committed Writing Desk revisions to an independent folder on the
computer running the app. On Windows the default is **TTSNative → Manuscript Backups** under
the account’s Windows Documents folder, including when Windows redirects Documents. Existing drafts
become eligible on first launch after upgrading. The host needs to be running to finish pending work.

In **Settings → Backup & recovery → Manuscript protection**, open the current folder, use **Choose
folder** on Windows or on a Mac running the [developer preview](macos-preview.md) or source build,
or enter the full path of a different folder or drive. The dialog opens on the host computer.
Cancel keeps the current location. Select **Save backup folder** to apply the new path.
**Use default folder** returns to the Documents location. Turn automatic backups off or on with
the checkbox. **Back up manuscripts now** retries
unavailable backups and makes a manual backup of saved drafts. Existing
archives stay in their original folder when you change the destination or turn off automatic
protection. Application uninstall, repair, rollback and **Delete my data** leave those archives in place.

Writing Desk reports the local save separately from external protection. While a backup is pending,
the latest local save may be ahead of the last archived revision. If backup becomes unavailable,
check the folder or reconnect the drive. On normal shutdown the app makes a short final backup
attempt. If that attempt is interrupted or the destination is unavailable, reopening the app lets
it pick up pending work from the committed library. Wait for **External backup current** before
disconnecting a drive or relying on the folder as your only copy.

After a chapter deletion, substantial text replacement, version restore, or confirmed Find and
replace, the app can also save the committed version from before the change. The pending queue is
bounded. If the library is lost before a revision reaches the external folder, that revision and
its pending recovery point may only have existed in the library. Keep a manual backup for a
milestone you want to retain.

Automatic history keeps eight recent snapshots plus up to fourteen daily and eight weekly recovery
points. Manual snapshots are retained for you to manage. **Show folder backups** reports the
total size of the listed archives. To remove a backup, open the folder in your file manager and check
the selected archive before deleting it.

### Recover a saved draft

1. Open **Manuscript protection** and choose **Show folder backups**. Review the title, date and
   revision. For a ZIP from another folder or computer, choose the file and select
   **Inspect manuscript ZIP**.
2. Select **Recover manuscript** after reviewing the backup information. An existing book keeps
   its current draft and recovery opens a separate manuscript.
3. Open the recovered manuscript to check the text, chapter order and author. To recover a deleted
   chapter, copy its Markdown into a new chapter in your current manuscript.

You can read a manuscript ZIP without TTSNative. Its numbered Markdown files preserve the chapter
source, including formatting. A versioned manifest records the stable manuscript and chapter IDs,
chapter order, titles, author and save information and checksums detect damage. TTSNative verifies
the archive before recovery. Use a compatible version to restore it. The app’s own version history
is convenient while the library is intact. The external folder provides another way back after the
library has been lost.

The ZIP contains private manuscript text in a readable form. Anyone with access to it can read it.
If Windows redirects Documents to OneDrive, or you select a folder watched by another sync client,
that service may copy the archives. TTSNative writes them to the configured file path.
[How OneDrive backs up Documents](https://support.microsoft.com/en-us/onedrive/back-up-your-folders-with-onedrive)
Custom voices, recordings, reading-copy settings and exported audiobooks travel with your
[portable library backups](#portable-backups). An independent directory on the same drive can help
after app removal or library damage. Use a separate drive or include your manuscript backup folder
in your own system backups for protection against drive loss.

## Portable backups

Choose **Essential library** to keep documents and their saved original files, writing drafts and revisions, comments and their anchors, bookmarks, casts, reading positions, covers, voices, recordings, downloaded included books and imported sounds. **Complete with exports** also keeps finished audiobooks and saved sentences for unfinished exports. Both scopes exclude generated playback clips, downloaded engines and models, per-device settings, and credentials. Reconnect integrations and pair devices again on a new installation.

Pause active jobs before you create a backup. The archive includes your saved Writing desk manuscripts and a consistent SQLite snapshot and checksums of the application-owned files. TTSNative refuses to finish if it detects that those files or the database changed during the copy. When the backup appears in Settings, use **Verify**, then **Download** to store it on another drive. The ZIP is readable by anyone with access to that file. Use an encrypted drive or volume for private material.

Use **Restore separate library** for a backup listed in Settings. For a ZIP saved to another drive or downloaded on a different computer, choose the file under **Portable backups** and restore it into its own verified folder. Keep the current library available and close its app before switching profiles. The program also includes offline commands for machines where the Settings page cannot open.

```powershell
ltts recovery verify 'D:\My backups\TTSNative-library.zip'
ltts recovery restore 'D:\My backups\TTSNative-library.zip' --destination 'D:\Recovered libraries'
```

## Recover from a backup when the Windows app won't open

For a direct Windows installation of 2.5.0 or later, the bundled recovery command can run while the
app is closed. First keep a private copy of the closed current data folder, including any matching
SQLite WAL and SHM files, so work saved after the update remains available. Select the compatible
ZIP you saved before upgrading and create a recovery parent on a drive with enough free space.
These PowerShell commands use the default direct install path. Adjust the paths for your installation.

```powershell
$backend = Join-Path $env:LOCALAPPDATA 'TTSNative\runtime\python\ttsnative-backend.exe'
$archive = 'D:\My backups\TTSNative-before-update.zip'
$destination = 'D:\TTSNative recovered libraries'
New-Item -ItemType Directory -Path $destination -Force | Out-Null
& $backend -I -B -m ltts.cli recovery verify $archive
if ($LASTEXITCODE -eq 0) {
    & $backend -I -B -m ltts.cli recovery restore $archive --destination $destination
}
```

The destination is an existing parent folder. The command writes and verifies a new uniquely named
child folder there. The backup and the active library stay in place. Check the schema reported by
verification against the [target version](windows-version-compatibility.md). If the packaged runtime
cannot launch the command, use a compatible source checkout or working direct installation on another
computer. For an isolated source launch, set `LTTS_DATA_DIR` to the restored child folder. Keep the
original and the ZIP until you have checked the recovered library.

## What to keep

Open Settings → Storage to see the active data folder. For a normal Windows desktop installation, the user root is `%LOCALAPPDATA%\com.ttsnative.desktop` and the data folder is its `data` subfolder. Direct and Store builds designate that folder for the same Windows account. The MSIX manifest excludes it from virtualization. A source installation normally uses the checkout’s `data` directory. `LTTS_DATA_DIR`, `LTTS_MODELS_DIR` and `LTTS_ENGINES_DIR` can put the three stores on different drives.

**On-demand book downloads** counts EPUBs downloaded from Explore and saved in the app’s data folder. Books supplied with the installation appear in Explore as well. Copies saved with library documents are counted under **Original imported files**.

| Data and owner                                                      | Location and relationships                                                                                                                                                                                                                                                                                                          | Protection during upgrade and backup                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Imported or pasted reading text and library metadata, irreplaceable | `data/ltts.sqlite3`, documents, sections JSON, numbered segments, document details, cleanup choices and warnings                                                                                                                                                                                                                    | Included in the checkpoint. The database keeps the original filename and source hash for file imports. Copies of historical PDFs, EPUBs, Word documents and other originals remain wherever their owner saved them. Older releases deleted the temporary upload after extraction.                 |
| Edits, revisions, and comments, irreplaceable                       | With the editing migration, source bytes for newly retained uploads, paragraph history and comments belong to the SQLite library                                                                                                                                                                                                    | The database checkpoint includes all tables. Old imports cannot reconstruct their original source file. Verify exports, revision history and anchors when moving a library.                                                                                                                       |
| Reading state and casting, irreplaceable                            | Progress, bookmarks/notes, document and segment annotations, character assignments and aliases, cast presets, dialogue decisions, document presets, pronunciations and sound-effect placements in SQLite                                                                                                                            | Copy the database as a unit. Check segment references after edits as well as the resulting voices and positions.                                                                                                                                                                                  |
| Library organization, irreplaceable                                 | SQLite folders, shelf, favorites, genres, tags, collections, bundled-work links and hidden works; custom jacket images under `data/covers`                                                                                                                                                                                          | The checkpoint protects the rows. Include the covers directory in a full backup. The discovery text index is derived from the segments.                                                                                                                                                           |
| Voice Studio, irreplaceable                                         | SQLite profiles, blends, sessions and takes; `data/voices` contains reference recordings, old and current takes, candidate builds, voice files, styles, conditioning, adapters, tuning metadata and transcripts                                                                                                                     | Copy the entire voices tree together with its database. These are private recordings. Model files alone cannot recreate them.                                                                                                                                                                     |
| Completed and paused audiobooks, irreplaceable                      | SQLite jobs hold the request, status and result. `data/exports/<job-id>/` contains output and `parts/` saved sentences. Downloads and CLI outputs can also live outside the data folder.                                                                                                                                            | Include all export folders; separately copy outputs saved elsewhere. Keep unrecognized export folders after restoring older metadata. A running export can mutate its database and files independently. Stop the app before a full copy.                                                          |
| Generated playback clips, regenerable                               | SQLite audio_cache maps keys and timing to WAVs in `data/cache/audio`. `data/tmp` holds extraction and assembly scratch files.                                                                                                                                                                                                      | A database checkpoint excludes WAVs. Copy cached audio only when exact clips matter. Scratch is cleared at startup.                                                                                                                                                                               |
| Bundled/downloaded books, optional downloads                        | Bundled read-only assets in app resources and `data/included-books` copies, with literary-catalog and edition links in the database                                                                                                                                                                                                 | Preserve the library DB for the imported and personalized edition. Optional resource downloads can be obtained again while their versions remain available.                                                                                                                                       |
| Engine binaries and models, optional downloads                      | Bundled runtime and model resources in the install directory, optional artifacts under configured `models` and `engines`, desktop Python and uv caches under `tools`                                                                                                                                                                | A checkpoint excludes these trees. Preserve specific versions separately for offline use. A saved recording or trained adapter belongs with voices, even when it needs a particular engine to run.                                                                                                |
| Music and sound effects                                             | Released background tracks and sound assets are app resources. Per-device music/SFX choices are browser settings; placed effects and analysis are SQLite rows.                                                                                                                                                                      | Separately back up any user-created/imported media at its actual location. Newly added media stores must have an inventory and restore test before release.                                                                                                                                       |
| Preferences and local integrations                                  | Server preferences and integration configuration in SQLite; desktop updater preferences in `desktop.json`; WebView2 under `EBWebView`; each browser origin stores its own reader appearance, cleanup, music, SFX, favorites and other choices. Window position is under the roaming app folder.                                     | Checkpoints cover only the SQLite portion. Save `desktop.json` and separate user settings when appropriate. Browser profiles contain private data and logins. Avoid distributing entire profiles.                                                                                                 |
| Credentials and pairing, sensitive                                  | Audiobookshelf credential file under `data/secrets` (Windows DPAPI for this account; owner permissions elsewhere), LAN device token hashes and speech API token hash in SQLite. Pairing cookies stay on the device. Environment-configured server tokens and TLS keys live outside the database, as do agent discovery credentials. | The DB checkpoint contains integration configuration and credential hashes. Keep it private. Exclude secrets and discovery files from portable exports. Pair again and re-enter credentials on another machine. DPAPI-protected files require their originating Windows account and key material. |
| Logs, diagnostics, comparisons                                      | Desktop `logs`, CLI `data/comparisons` or selected output paths, browser downloads, installer registry entries and associations                                                                                                                                                                                                     | Preserve explicitly saved reports or comparison audio separately. Logs and installer registrations are outside the database.                                                                                                                                                                      |

## Before an update or a move

The 2.6.0 development **Direct** update flow creates and verifies a local **Complete with exports**
ZIP before requesting the signed updater. The remaining [2.6.0 protection plan](../architecture/desktop-and-releases.md#managed-recovery-roadmap)
covers native enforcement, writes after backup creation and unsaved Writing Desk drafts. Use the
manual backup steps below for Store updates, downloaded installers and updates started from a Direct
app older than 2.6.0. Keep a separate-drive copy for recovery if the data drive fails.

The 2.6.0 recovery list should identify an **Automatic pre-update backup** by source app version
and timestamp in **Settings → Backup & recovery**. Use **Verify** to check that archive,
**Download** to keep a separate copy, and **Restore separate library** to stage a recovery. In a
default Windows desktop installation, local portable archives are in
`%LOCALAPPDATA%\com.ttsnative.desktop\data\recovery\portable`. If the app cannot open, use the
[offline recovery steps](#recover-from-a-backup-when-the-windows-app-wont-open) with a compatible
archive from there or another drive.

The planned retention keeps the latest three verified automatic Direct pre-update copies per library
when three exist. Rotation applies to known managed copies after another archive verifies. Busy
archives or files that cannot be removed can be left for a later pass. Keep manually created or
downloaded backups and the last known-good copy. External manuscript archives have their own
[retention and recovery](#automatic-manuscript-protection).

1. Save open drafts and pause active exports. In the direct installer’s update dialog, choose **Back up first**. Microsoft Store users can take a backup from **Settings → About** before the Store updates in the background. If your current version has no update reminder, open **Settings → Backup & recovery** before installing the new version.
2. Use **Complete with exports**, select **Create portable backup**, then **Verify backup** and **Download**. Save or move this ZIP to a separate drive, preferably encrypted. The updater does not manage files on that drive.
3. Under **Device preferences**, save the settings file beside the ZIP if you want to recover this app window or browser’s voice favorites, reading layout and audio choices. From 2.9.0, the background music switch stays on this device. Restoring a track and volume leaves the switch alone. Create one file from each browser profile you use. The file can be restored if the local app opens at a different address. Save drafts to the app before backup and preserve files saved outside the library separately.
4. For a same-account Windows profile copy, close TTSNative, any source server using its library, and its workers. Copy `%LOCALAPPDATA%\com.ttsnative.desktop` to private storage. Keep its database and any `-wal` and `-shm` files together. `%APPDATA%\com.ttsnative.desktop` holds the remembered window size and position. Device credentials may require the original account or re-pairing.
5. Keep the dated ZIP until the new version opens your books and saved writing, comments and bookmarks. Play a recording, open a completed export and check an unfinished export. For a move or recovery, restore to a fresh folder and reconfigure integrations as needed.

## After a failed update

An archive made before the update preserves the library as it was at backup time. If you used the
newer version before the failure, preserve its closed library separately before starting recovery.
The [offline recovery command](#recover-from-a-backup-when-the-windows-app-wont-open) restores the
earlier archive to its own folder and leaves the newer work in place.

A schema upgrade of an existing versioned database first obtains a SQLite writer lock and reads committed data through SQLite’s online backup API, including committed WAL pages. The app stages and verifies a separate restored database before publishing the checkpoint in `data/recovery/schema-*`. The manifest records its SHA-256, byte size, time and schema versions. The app runs the pending schema changes and integrity checks in one transaction. A crash before commit leaves the earlier schema available on reopening. A low-space or failed checkpoint blocks the upgrade. Interrupted staging folders beginning with a dot are incomplete.

If an update fails, keep the complete library and its recovery folder. Free space on the **data drive** and retry the compatible version. A checkpoint can need temporary space for the snapshot and its restore rehearsal as well as the upgrade. If launch fails, close TTSNative and first copy the entire closed user folder to a new protected location. Repair or reinstall the **same or a newer compatible app version**. Direct uninstall normally retains user data; declining data deletion keeps the library. Store app removal is designed to preserve the unvirtualized library. Explicit data erasure can remove local checkpoints as well.

If the app opens, verify the checkpoint and stage a separate restored copy in Backup & recovery. Compare the current and recovered libraries before replacing anything. For an isolated recovery with the app closed, duplicate the full library folder, move its database and any matching WAL/SHM files together into a separate retained folder, then place the verified checkpoint database in the duplicate. Use a separate test profile or source installation pointed at that duplicate. Keep newer exports and voices even when an older checkpoint lacks their metadata. For a desktop installation that still cannot start, preserve both copies and request help with the version and error shown. Never send private documents, recordings, databases, manifests containing private file names, credentials or keys in a public support request.

Current builds reject newer schema versions. An application checkpoint on the same drive cannot protect against losing that drive.

## Return to an earlier version

Follow the [Windows app instructions](https://github.com/carsonmcrae/ttsnative/wiki/Windows-App#return-to-an-earlier-version)
to install an official older version in a separate Windows account or Windows 11 virtual machine. Keep
a verified backup of the current library on another drive and leave the current installation and
library in their original account. An older release may lack current schema checks. The 2.5.0
acceptance trials found that the historical 2.1.0 installer could replace newer app files in silent mode.

Choose a pre-upgrade library backup made by the version you are returning to. If you have a portable
backup with a library schema that version supports, verify it and restore it to a separate folder
with a compatible recovery tool. Copy the restored library into the isolated installation while it is
closed. Keep the backup unchanged, including any matching SQLite `-wal` and `-shm` files in a
closed-folder copy. Reinstall optional engines in the isolated account as needed, and reconnect
integrations that need credentials from that account.

A portable ZIP or a checkpoint preserves its database schema. With only a newer library backup,
start the older version with an empty library. A schema checkpoint covers the database, so missing
recordings, originals and exports must come from a separate file backup. A restored copy contains
only the work saved as of that backup. Keep newer work in the current library and export or reimport
files where the older version supports their format.

The [2.5.0 Windows acceptance trials](../readiness/2.5.0/acceptance.md) tested upgrades from published
2.1.0, 2.2.0 and 2.4.0, and separately opened a compatible schema-16 copy in 2.1.0 while retaining the
schema-25 profile. Use that same separation for historical releases. Installed forward-upgrade
trials verify specific source and candidate pairs. A standalone managed version switch requires
separate installed qualification starting with the 2.6.0 baseline. See the
[Windows version record](windows-version-compatibility.md) for the support boundaries.

## Migration and support map

For release-specific file and engine compatibility, supported recovery routes and the meaning of a
compatibility status, see the [Windows version record](windows-version-compatibility.md).

| SQLite user_version | What changed                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 1                   | Core documents, segments, progress, profiles, cache, jobs, preferences. Published 2.0.0 source release.               |
| 2–4                 | Studio profiles, draft sessions and takes, tone settings, rename to cleanup settings.                                 |
| 5–7                 | Pronunciations and bookmarks, styles and cast, audiobook details and local integration settings.                      |
| 8–10                | Existing styles moved to annotation rows, cast and presets, previous takes, blends.                                   |
| 11–13               | Paired devices, pinned addresses and refusal metadata, document-specific dictionary entries.                          |
| 14–16               | Library organization, bundled-work links and immersive preset records. Published 2.1.0 uses 16.                       |
| 17                  | Document sound-effect placements and per-section analyses. Published 2.2.0 and 2.3.0.                                 |
| 18–20               | Cached word timing, character aliases, full-text discovery index with backfill and triggers. Published 2.4.0 uses 20. |
| 21                  | Editing, archival source content and comments in SQLite.                                                              |
| 22                  | Imported sound and music records and their document or section assignments.                                           |
| 23–25               | Writing Desk manuscripts, edited Markdown and chapter revision history. Published 2.5.0 uses 25.                      |

Schema 28 can also have the table `pronunciation_sounds`, the exact sounds chosen for a pronunciation. It is
created beside the numbered schema since 2.11.0. Versions from 2.6.0 open the library, ignore that table
and read the rule's spelling. SQLite removes a rule's sounds with the rule in every version. Complete
portable backups include the table.

Version 1.0.0 predates SQLite. Preserve its prompt files, `outputs` and other user-selected files in
their legacy locations. Desktop installers start with 2.1.0, the first installed SQLite upgrade
boundary. Deterministic tests pin each published 2.x SQL migration registry’s content to its tag.
The format-3 release gate for 2.6.0 requires installed Direct upgrades from the latest public
GitHub installer, 2.1.0 and 2.2.0. Use a disposable profile and synthetic data for every installed
trial. The predefined 2.2 and 2.3 schemas are identical.

Each Direct trial records the installed upgrade, restored backup and functional comparisons.
Full trials also record forced failures. See [Windows trial scope](release-process.md#windows-trial-scope).

## Recording an installed upgrade trial

Use an isolated disposable Windows account or VM and synthetic material only. Record the source installer's exact version
and SHA-256 before installing it. Populate the installed app, capture the synthetic library's
inventory and hashes, and run the exact candidate direct installer over that installation. Restart
the app, exercise the fixture, and restore a portable backup into a separate library for the third
inventory. Record hashes of ordered inventories and hash exported audio and imported bytes directly.
Check usability as well as content. Use the features available in the source version, and test new
edits, comments and media separately after the upgrade and restore.

Follow the [Windows trial procedure](windows-preservation-trial.md) for setup, upgrade, recovery and
functional checks. In `docs/readiness/<version>/data-preservation.json` record format `3`, the exact
tested `candidateCommit`, the integer `targetSchema`, and a `runs` object. It contains `nsis` for
the latest published GitHub installer. Full trials add `nsis-2.1.0` and `nsis-2.2.0`. Each entry contains a flat
filename, such as `preservation-nsis.json`, and the SHA-256 of that file. Store the evidence files
alongside the report.

Omitted `trialScope` means `"full"`. To request a [focused trial](windows-preservation-trial.md#focused-trial),
set `trialScope` to `"focused"`, include only the latest `nsis` run and supply two text fields
in the report. In `scopeReason`, describe the complete change since the last tag and why no
high-risk boundary changed. In `featureCheck`, record who exercised the affected workflows,
when and on which Windows build, what they observed and where the captures are kept. Record the
unchanged source schema once in `migrationPath`. Keep the same hash, inventory, restart, restore,
usability and artifact requirements. The gate checks the Git diff and prior tagged evidence.

Record the prepared direct installer's digest in `candidatePackages.nsis`. Use those same installer
bytes for every trial. Record the latest published direct baseline's `sourceVersion` and package
`sha256` in `channelBaselines.nsis`. The gate checks the latest public GitHub release and the exact
EXE asset names and digests for all three sources. Verify the published manifest and provenance,
retain the source package needed for each trial, and record its matching `sourcePackageSha256`.
Update the [compatibility record](windows-version-compatibility.md) when the published source
advances. From 2.9.0 onward the gate reads the starting schema from the source tag's report.

Set `artifactCertification.tag` to the protected `vX.Y.Z-candidate.N` tag, and record the successful
preparation run and attempt in `runId` and `runAttempt`. List all six original artifact SHA-256
digests in `artifactCertification.files`. The MSIX is the unsigned production-identity package
from the same run and stays available for the separate Partner Center submission.

| Field              | File                            |
| ------------------ | ------------------------------- |
| `nsis`             | `TTSNative-Setup-X.Y.Z.exe`     |
| `updaterSignature` | `TTSNative-Setup-X.Y.Z.exe.sig` |
| `updaterManifest`  | `latest.json`                   |
| `runtimeManifest`  | `desktop-runtime-manifest.json` |
| `desktopSbom`      | `sbom-desktop-shell.cdx.json`   |
| `storeSubmission`  | `TTSNative-X.Y.Z.msix`          |

Each installed evidence file must record all of the following:

- `method` equal to `installed-upgrade`, `result` equal to `passed`, `sourceVersion`,
  `destinationVersion`, `candidateCommit`, `channel` equal to `nsis`, `fixture`, `sourcePackageSha256`,
  `candidatePackageSha256`, and the complete consecutive `migrationPath` from source to destination.
- Under `comparisons`, a record for each of `document-text`, `bookmarks-progress`, `annotations-casts`, `pronunciations`, `shelf`, `voice-profiles-recordings`, `export-output`, `export-workspace` and `preferences-integrations`. Each needs `before`, `after` and `restored` SHA-256 strings and the boolean `usable`. Compare canonical content or fixture-owned bytes. Keep installation-specific timestamps out of the hash only when a documented normalization explains the difference.
- Under `checks`, record true outcomes for publishedPackageInstalled, candidateUpdateApplied, applicationRestarted, referencesResolved, sqliteIntegrity, backupRestored, restoredLibraryOpened, editHistoryAndCommentsRestored, importedMediaRestored and portableRestoreVerified.
- Full trials also require migrationInterruptionRecovered, failedLaunchRecovered, insufficientSpaceHandled and installerRollbackVerified. Omit these four when untested in a focused trial. A recorded failure blocks both scopes. Keep the tester, machine/build, timestamp, trial record, capture references and fixture inventories with the evidence. Never mark an untested check as passed.

The `installerRollbackVerified` evidence covers the isolated earlier-installer and library recovery
trial in this report. Record later managed recovery qualification separately, for the exact
supported version pairs and channel in the [compatibility baseline](windows-version-compatibility.md#development-and-future-releases).

Unit tests deliberately use synthetic gate input to verify that missing, simulated, incomplete or changed evidence blocks publication. These generated acceptance objects must never become release evidence.
