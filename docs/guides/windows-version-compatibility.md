# Windows version compatibility

Use this record when choosing an earlier Windows installer or official source tag. Each version has a
maximum SQLite schema it understands. An older app can also miss newer formats, settings or model
features even when the schema number matches. Historical 2.1.0–2.4.0 builds lack the current guard
that rejects a newer schema at startup. Use a separate library copy and keep your original
installation and all newer work available. [Windows recovery steps](data-safety.md#return-to-an-earlier-version)

## Published releases

| Version                         | SQLite schema | Library backup and recovery                                                                                                                                                                                | Material differences when returning to this version                                                                                                                                                                                                                                                               |
| ------------------------------- | ------------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [2.1.0](../releases/2.1.0.md)   |            16 | Use a closed-folder copy from 2.1.0. The 2.5.0 trials opened a separate schema-16 recovery copy. The original 2.1.0 silent installer can replace newer app files.                                          | Reading, Voice Studio, casts, dictionary, bookmarks, audiobook export and background music are present. Document sound-effect placements and suggested effects start in 2.2.0. Matched voices, Piper, scanned PDF recognition and Writing Desk arrive later.                                                      |
| [2.2.0](../releases/2.2.0.md)   |            17 | Use a closed-folder copy from 2.2.0. The 2.5.0 trials verified its forward upgrade and recovery. Schema 17 is shared with 2.3.0.                                                                           | Adds placed and suggested document sound effects and immersive reading arrangements. It predates matched-voice creation, newer Chatterbox setup handling, Piper, scanned PDF recognition and Writing Desk.                                                                                                        |
| [2.3.0](../releases/2.3.0.md)   |            17 | Use a closed-folder copy from 2.3.0. The identical SQLite registry to 2.2.0 establishes the database schema, while arbitrary 2.3.0-to-2.2.0 library use remains unverified.                                | Voice Studio can make a matched voice using built-in voices while retaining the reference recording. Chatterbox offers improved setup recovery. The first public Store package was 2.3.0. Cast aliases, the PDF scan review and the Piper voices arrive in 2.4.0.                                                 |
| [2.4.0](../releases/2.4.0.md)   |            20 | Use a closed-folder copy from 2.4.0. The 2.5.0 installed trial and the published signed update both verified the forward path.                                                                             | Adds cast aliases, cached word timings, indexed search, scanned PDF recognition and review, and optional Kristin and Norman Piper voices. Retained original bytes, document edit history, comments and Writing Desk drafts are 2.5.0 features.                                                                    |
| [2.5.0](../releases/2.5.0.md)   |            25 | Adds database checkpoints and version 1 Essential and Complete portable ZIPs. Verify the archive and stage the restore in a separate folder. The ZIP manifest records the schema of the restored database. | Adds Writing Desk drafts and chapter revisions, edited documents and comments, retained originals for eligible new imports, and imported audio placements. Optional additions include Denis, NVIDIA Kokoro acceleration, Voice Designer and Harbor Narrator, offline English dictation, and local writing models. |
| [2.6.0](../releases/2.6.0.md)   |            28 | Direct updates verify a Complete portable backup. Keep external manuscript archives separately.                                                                                                            | Supports narration rules, paragraph indentation and imported-book language metadata. The 2.6.1 patch keeps schema 28.                                                                                                                                                                                             |
| [2.6.1](../releases/2.6.1.md)   |            28 | Retains the 2.6.0 backup protections.                                                                                                                                                                      | The 2.7.0 idle preference lives outside the library. Earlier apps ignore it and still use their previous idle timeout.                                                                                                                                                                                            |
| [2.7.0](../releases/2.7.0.md)   |            28 | Keeps the 2.6.1 library schema and Complete backup format. [Installed trials](../readiness/2.7.0/acceptance.md) verified upgrades and independent restores.                                                | The 2.8.0 Chatterbox retake controls are unavailable here. Keep an exported audio copy if you need a particular reading.                                                                                                                                                                                          |
| [2.8.0](../releases/2.8.0.md)   |            28 | Retains schema 28 and the Complete backup format. [Installed trials](../readiness/2.8.0/acceptance.md) verified upgrades and restores from 2.7.0, 2.1.0 and 2.2.0.                                         | The Library saves a kept take with the sentence’s narration settings. Simple TTS takes last only for playback. Keep the original library when testing an earlier installer.                                                                                                                                       |
| [2.9.0](../releases/2.9.0.md)   |            28 | Keeps the 2.8.0 schema and Complete backup format. [Installed trials](../readiness/2.9.0/acceptance.md) verified upgrades and independent restores from 2.8.0, 2.1.0 and 2.2.0.                            | Earlier versions ignore the device's background music switch and use their own speech generation and volume adjustments. Keep exported audio if you need a particular reading.                                                                                                                                    |
| [2.10.0](../releases/2.10.0.md) |            28 | Keeps schema 28 and the Complete backup format. [Installed trials](../readiness/2.10.0/acceptance.md) verified upgrades and independent restores from 2.9.0, 2.1.0 and 2.2.0.                              | 2.9.0 can read saved corrections and edit history. Finish editing and export a copy before switching. The Proofread and Select all controls are new in 2.10.0.                                                                                                                                                    |
| [2.11.0](../releases/2.11.0.md) |            28 | Keeps schema 28 and the Complete backup format. [Installed trials](../readiness/2.11.0/acceptance.md) verified upgrades and independent restores from 2.10.0, 2.1.0 and 2.2.0.                             | 2.10.0 and earlier ignore the exact sounds of a pronunciation and read its spelling, and play a fine-tuned voice at full strength. See [exact sounds and fine-tune strength](#exact-sounds-and-fine-tune-strength-2110).                                                                                          |
| [2.12.0](../releases/2.12.0.md) |            28 | Keeps schema 28 and the Complete backup format. [Installed trials](../readiness/2.12.0/acceptance.md) verified upgrades and independent restores from 2.11.0, 2.1.0 and 2.2.0.                             | 2.11.0 has no export clock and indents only the first line of a paragraph. See [export timing and reading layout](#export-timing-and-reading-layout-2120).                                                                                                                                                        |

All listed releases import TXT, Markdown, text PDFs, DOCX, EPUB, HTML, FB2 (including zipped FB2) and
compatible unprotected PalmDOC MOBI. Installing an earlier reader keeps its own format limitations.
For example, scanned-PDF recognition starts in 2.4.0 and needs its optional text-recognition tool.
Exported audio and original files can be opened independently where their format is supported.
The [format guide](../../README.md#supported-formats) describes the reader's current limits.

The [2.13.0 preservation report](../readiness/2.13.0/data-preservation.json) covers the latest full
installed trials. Earlier reports cover [2.12.0](../readiness/2.12.0/data-preservation.json),
[2.11.0](../readiness/2.11.0/data-preservation.json) and
[2.10.0](../readiness/2.10.0/data-preservation.json).
Proofreading and bulk selection leave the library schema, voice files, manuscript archives
and Complete backup format unchanged.
Proofreading uses the existing document revision and export formats.
It changes the reading copy and leaves both the imported original and any Writing Desk
manuscript intact. Unsaved sentence drafts do not transfer to another version. Keep a
verified Complete backup before switching. The trials did not qualify a managed downgrade.

In 2.9.0 and later the player stores the background music switch separately on this device.
Older versions ignore it and still read the track and volume. Device backups leave the switch alone.
The Simple TTS slider shares the existing device volume setting. The newer engine and speech
levels use fresh generated audio, so the first playback may take longer. An earlier version
uses its own synthesis behavior and can sound different for the same saved take. Existing
exports, original voice samples and external manuscript backups stay intact.

These releases include Kokoro and offer optional Chatterbox Turbo. Use each release's own setup
to install its supported optional runtimes. Keep voice recordings, models you cannot recreate, and
voice metadata. A voice share has a versioned manifest, but matching format versions do not establish
that an older app can run a newer model, consume its adapter, or preserve unfamiliar voice settings.
Reinstall supported reproducible runtimes instead of copying engine environments between installs.

2.5.0 includes desktop dependency security fixes for [RUSTSEC-2026-0486](https://rustsec.org/advisories/RUSTSEC-2026-0486.html)
and [RUSTSEC-2026-0386](https://rustsec.org/advisories/RUSTSEC-2026-0386.html). The 2.4.0 source used
the older locked versions. Check the tagged release notes and security advisories for the exact
target. An installer being available does not establish that it includes current security fixes.

Installed Windows trials verified the signed direct updater for
[2.1.0 to 2.2.0](../readiness/2.2.0/acceptance.md#after-publishing),
[2.2.0 to 2.3.0](../readiness/2.3.0/post-publication.md#actual-published-220-to-230-update),
[2.3.0 to 2.4.0](../readiness/2.4.0/acceptance.md#after-publishing) and
[2.4.0 to 2.5.0](../readiness/2.5.0/acceptance.md#after-publishing). The
[2.7.0 to 2.8.0](../readiness/2.8.0/acceptance.md#after-publishing) and
[2.8.0 to 2.9.0](../readiness/2.9.0/acceptance.md#after-publishing) updates also preserved
the test document through restart. The [2.9.0 to 2.10.0 update](../readiness/2.10.0/acceptance.md#after-publishing)
reopened the original text and its bookmark offline. The
[2.10.0 to 2.11.0 update](../readiness/2.11.0/acceptance.md#after-publishing) also kept a saved
pronunciation. The [2.11.0 to 2.12.0](../readiness/2.12.0/acceptance.md#after-publishing) and
[2.12.0 to 2.13.0](../readiness/2.13.0/acceptance.md#after-publishing) updates reopened
the test document with the same text, bookmark and pronunciation. The
[2.5.0 installed acceptance record](../readiness/2.5.0/acceptance.md#before-release) also records
direct upgrades from 2.1.0 and 2.2.0 and the scope of the rollback trials. The
[2.4.0 private Store package trial](../readiness/2.4.0/acceptance.md#before-release) was an
offline in-place sideload upgrade from 2.3.0.9. The result covers that test package, with Store
delivery and cross-channel rollback requiring separate evidence.
The [data migration map](data-safety.md#migration-and-support-map) links schema numbers to the stored
data they introduce. The [server migration tests](../../apps/server/tests/test_data_recovery.py) pin
the published migrations through 2.4.0. The installed 2.5.0 trial verified schema 25.

## Choosing a downgrade target

| Status                                       | What to do                                                                                                                                                                                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Compatible with the current library**      | Use this label only when the exact source and target have verified read, edit and return behavior for the relevant schema, formats and features. Test with a copy before using your only library. A matching schema number is one input. |
| **Requires a compatible pre-upgrade backup** | The target cannot use the current library. Use a copy of a verified backup that the target can open. Work created after that backup remains in the newer library.                                                                        |
| **Requires a separate library**              | Run the target with an empty or separately populated library. Import selected original files in formats the older app supports. Keep the library and installation you use now available.                                                 |
| **Unsupported or withdrawn**                 | The version or channel is unsupported for the requested operation, or its installer was withdrawn. Follow the release-specific restriction or advisory. A published Store listing provides the version Microsoft currently delivers.     |
| **Compatibility unknown**                    | Exact compatibility could not be established. Keep the library on a known compatible installer. A clean, isolated library can be used for investigation only if the installer itself is verified and eligible.                           |

A newer snapshot retains its schema when copied or restored. For example, a 2.5.0 library needs a
separate 2.4.0-compatible backup to open all recoverable work in 2.4.0. A fresh 2.4.0 library can read
a copy exported to TXT, Markdown or DOCX, while the newer library retains the draft revision history,
document comments and original links. Even with a compatible backup, saved exports, recordings and
other side files can only be recovered if the backup includes them.

## Development and future releases

Record the [trial scope](release-process.md#windows-trial-scope) with each new candidate.
A focused result covers only the recorded source and restore. Preserve the last full legacy
evidence with its original version and date. Neither scope qualifies a managed rollback by itself.

2.6.0 starts the managed recovery compatibility baseline. Its published schema has
migrations through 28 for narration rules and emphasis, paragraph indentation with edit history,
and imported-book language metadata. The Direct update dialog creates and verifies a
Complete portable backup before invoking the signed updater. Record the exact schema, file formats,
backup protections and supported upgrade paths after installed candidate acceptance. The standalone
coordinator has a separate development and acceptance track.

Preserve installed forward upgrades from supported older releases. For managed recovery, qualify
each source version, target version, installer channel and library path starting with 2.6.0. The
baseline establishes a version to recover to in later releases. The next eligible release can add
one predecessor and a subsequent release can add a second. Maintain the current release and the two
newest eligible predecessors as that window becomes available. A known security issue, an unsupported
installation channel or an inconclusive data result can leave a smaller supported window.

Pre-2.6.0 recovery remains best effort. Keep the exact installed observations, supported forward
upgrades, and documented isolated or offline recovery routes above. A historical lab result covers
the tested Windows build, installer bytes and library scenario. Require production installed
evidence before showing an exact pair as supported. Website and archive availability follow the
[installer retention policy](release-process.md#windows-installer-retention).

The [installed trial procedure](windows-preservation-trial.md#verify-earlier-version-recovery) lists
the evidence to record. Follow the [release compatibility rules](release-process.md#persisted-data-and-recovery-compatibility)
when updating this record.

### Book Composer

The development Book Composer shares the existing Writing Desk database schema. Its independent
manuscript archives use `ttsnative.manuscript/1`, which 2.5.0 and earlier builds cannot restore
as a complete book. The numbered chapter Markdown remains readable and can be imported individually
where Markdown import is supported. Recovery to a fresh compatible profile has been verified with
synthetic manuscripts. Installed upgrade, repair, uninstall, channel switching and rollback checks
for the external folder remain part of candidate acceptance.

### Large file review (2.13.0)

Large books and selected EPUB sections use the existing schema 28 reading copy and source file.
The original contains all sections. Complete backups and external manuscript snapshots keep their
existing formats. A compatible earlier reader can open the saved sections, but can reject a fresh
import, edit or restore above its text limit. Keep the newer library intact and use a separate
recovery copy when trying an older reader.

The [installed EPUB trial](../readiness/2.13.0/acceptance.md#before-release) verified a
42-section book, a two-section reading copy and the complete originals after restarting the
app and restoring a Complete backup. The [packaged trial](../readiness/2.13.0/store-trial.md)
covers an offline test installation. Microsoft Store delivery is separate.

### Export timing and reading layout (2.12.0)

2.12.0 keeps schema 28 and the existing Complete backup and external manuscript
formats. The clock and estimates exist only while an export runs. Indentation uses the line breaks
already in the reading copy. The pronunciation hint changes no saved pronunciation fields.
2.11.0 has no export clock and indents only the first line of each paragraph. It can still use the
same pronunciation rules. No reverse migration is required by these changes.

[Installed trials](../readiness/2.12.0/acceptance.md#before-release) verified upgrades and separate
Complete backup restores from 2.11.0, 2.1.0 and 2.2.0. The restored copies resumed paused narration
and finished the WAV. These trials did not qualify a managed downgrade. Keep a verified Complete backup
and retain the newer library and external manuscript copies separately before switching versions.

### Exact sounds and fine-tune strength (2.11.0)

2.11.0 keeps schema 28. A pronunciation can hold exact sounds in the table `pronunciation_sounds`, which
2.6.0 to 2.10.0 ignore: they read the rule's spelling, in built-in voices too. If one of them changes that
spelling, 2.11.0 drops the sounds chosen for the old one. A dictionary exported with exact sounds is
format version 2, which earlier versions refuse without changing anything; one without exact sounds is
still version 1. Earlier versions play a fine-tuned voice at full strength.

The [server tests](../../apps/server/tests/test_pronunciation_sounds.py) change a rule the way an earlier version
does.

### Custom writing model

Custom model activation adds the `local-assistant-custom-selection` preference row. The existing
`local-assistant` row keeps the last native provider and native model. On a library copy with a
schema 2.5.0 can open, its Assistant reads and saves that native selection and leaves the separate
custom row alone. 2.4.0 has no writing assistant. Neither earlier version can use the custom
connection. A return to the newer app can resume the custom selection when its verified revision
still matches the original host connection.

The custom endpoint, model and API key are stored together in the host's credential store, using
Windows account protection. Checkpoints and portable backups carry SQLite preferences, which can
include the selected model ID and verification record. They exclude the connection file. To use
the model in a library restored to a separate folder or another computer, enter the endpoint and
key again and test the connection. Keep the original library and its supported app available.
The installed 2.6.0 recovery paths for this feature remain unverified.

**Clear saved key** keeps the endpoint and model on this host, removes the credential, and requires
new verification. **Disconnect** removes the connection. Reopening a checkpoint or portable
backup in a fresh profile cannot recover the key. Returning to the original profile uses whatever
connection that profile still has. **Delete my data** removes the profile's credential store.
Installed acceptance should check that a subsequent clean launch asks for the connection again.
