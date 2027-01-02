# TTSNative 2.12.0 Windows acceptance

[Protected preparation](https://github.com/carsonmcrae/ttsnative/actions/runs/53198514331)
built `v2.12.0-candidate.1` from `95d6c440383fb586ae7d641cda3b56f741a77966` on attempt 1.
[Inference and browser tests](https://github.com/carsonmcrae/ttsnative/actions/runs/53198517168)
passed on the same commit. Installed trials used synthetic documents and audio in isolated
Windows 11 build 26300 guests. Audio checks were automated. No listening or physical phone
test was performed.

## Before release

- [x] (required) **Windows packages.** — verified: 2027-01-01 on Windows. Both package hashes,
      all eight attestations, both runtime inventories and the Store identity matched the same
      attempt. The updater signature verified with the app's public key. The Direct installer
      did not have a Windows Authenticode signature.
- [x] (required) **Clean Direct installation.** — verified: 2027-01-01 in an offline guest.
      All 6,758 runtime files matched the Direct inventory. The bundled voice produced a
      148,204-byte WAV. Six imports reopened after a native restart. The edited paragraph
      and original download kept their respective texts. Closing the window stopped both processes.
- [x] (required) **Export timing.** — verified: 2027-01-01 in the same guest. During narration of
      24 sentences the queue showed 3 seconds elapsed and 78 seconds remaining for the chapter
      and queue. Pausing kept the saved audio and cleared the live times. Resuming started at
      zero, the estimates returned and the WAV finished. The timing cleared on completion.
- [x] **Reading and pronunciation.** — verified: 2027-01-01 on the release branch and in the
      installed guest. Browser tests distinguished a hard return from a wrapped line and checked
      the narrow export and pronunciation layouts. The installed app produced a spelling from IPA
      and saved both. A rule changed the bundled voice's audio and survived restart. The
      Chatterbox explanation was covered by software tests. No cloned voice was judged by ear.
- [x] **Writes during shutdown.** — verified: 2027-01-01 in the clean guest. An accepted write
      finished, a late mutation was refused and the backend exited cleanly.
- [x] (required) **Upgrades and independent restores.** — verified: 2027-01-01 in separate
      offline guests. The [preservation report](data-preservation.json) covers installed upgrades
      from 2.11.0, 2.1.0 and 2.2.0. All nine inventory comparisons matched before upgrade,
      after upgrade and after restoring a Complete backup. The restored copies reopened,
      resumed paused narration and finished the WAV. The second restore checked edits, anchored
      comments, the original text, imported audio and assignments. We retained the originals.
- [x] (required) **Recovery after interruption or failure.** — verified: 2027-01-01 in
      separate offline guests for all three sources. The installer refused the low-space disk.
      Recovery succeeded after an interrupted migration and a failed launch. The earlier app
      reopened an isolated copy while the newer profile remained intact. For 2.11.0, which
      already used schema 28, a separate 2.2.0 library exercised migration from schema 17.

The first 2.1.0 upgrade guest stopped advancing its clock after installer registration.
We retained it and repeated the upgrade in a fresh guest. The first restore guest also lost
clock progress and the app timed out at startup. A second guest restarted during the modern
restore check. The third, with the default virtual clock and 8 GB of RAM, completed both
restore checks in one run from the successful upgrade. Only complete runs count in the report.

## After publishing

- [x] (required) **Signed in-app update from Direct 2.11.0.** — verified: 2027-01-02 UTC
      on Windows 11. The public 2.11.0 app reported that it could not check while offline.
      After reconnecting the guest, the app offered 2.12.0. **Install and restart** reopened
      the app with the 2.12.0 release notes. The running server reported 2.12.0. A readback
      under the same document ID matched both sentences, the bookmark's position and note,
      and the saved pronunciation spelling.
- [x] (required) **Public Windows download.** — verified: 2027-01-02 UTC in a fresh offline
      Windows 11 guest. The [Release run](https://github.com/carsonmcrae/ttsnative/actions/runs/53219672520)
      published the [2.12.0 installer](https://github.com/carsonmcrae/ttsnative/releases/download/v2.12.0/TTSNative-Setup-2.12.0.exe)
      at 00:07 UTC. Its 431,090,163 bytes matched the certified package and published SHA-256
      `62319065a9b3a537971ec714f0bd7ce3a313e9f35cd5b5d55abd507ec90d99f1`.
      The updater manifest and signature verified. All 51 checks passed by 00:19 UTC.
      All 6,758 runtime files matched the inventory. The bundled voice produced a 148,204-byte
      WAV. Six imports, the edited text and exact sounds survived restart. A paused export
      resumed with its clock at zero and finished. Closing the app stopped both processes.
- [x] (required) **Website and release notes.** — verified: 2027-01-02 UTC after the
      [Pages deployment](https://github.com/carsonmcrae/ttsnative/actions/runs/53220688996).
      The home, installation, [download](https://ttsnative.com/download/) and
      [release notes](https://ttsnative.com/releases/2.12.0/) pages showed 2.12.0. The features
      page and [audiobook guide](https://ttsnative.com/guides/convert-epub-pdf-to-audiobook/)
      showed the export timing guidance. Installer, signature and checksum links returned
      HTTP 200 for 2.12.0, 2.11.0 and 2.10.0.

### Additional library checks

On 2027-01-02 UTC, a separate offline Windows 11 guest installed 2.11.0 and paused a WAV
export after one saved sentence. After upgrading to 2.12.0, the app created and verified a
Complete backup before the export resumed. Both the upgraded library and the independently
restored copy kept the hard return as a line boundary, the paragraph indent, the attached
comment and its quoted text, and the spelling and IPA for the same pronunciation. Both
resumed with the saved sentence, started the clock at zero, showed a fresh estimate and
completed the export.

The first retention check looked for the restore at its old location. Moving the test library
aside had also moved its recovery folder. A read-only SQLite check at the retained paths
confirmed the document in all three databases. The upgraded library, its recovery copy and
the active restored library each passed `PRAGMA quick_check`.

The [packaged Windows trial](store-trial.md) records the separate MSIX checks.

## Blockers

- [x] **Incomplete 2.1.0 guest trials.** — verified: 2027-01-01 in the replacement Windows
      guests. The fresh upgrade passed the inventory comparison. A fresh independent restore
      from that upgrade passed both readbacks, resumed the saved narration and retained the
      source profiles. The preservation validator accepted the complete receipts.
