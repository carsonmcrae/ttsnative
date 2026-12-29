# TTSNative 2.10.0 Windows Direct acceptance

The [protected preparation](https://github.com/carsonmcrae/ttsnative/actions/runs/52588275775)
built `v2.10.0-candidate.1` at `a0480becdc7ec851cd34a1de6dd54eda125ef0d9` on attempt 1.
The [preservation report](data-preservation.json) records the full Windows trial.
The [browser and inference run](https://github.com/carsonmcrae/ttsnative/actions/runs/52585507261)
covered the release branch. The installed checks below used synthetic data in isolated
Windows 11 build 26300 guests. Audio checks were automated.

## Before release

- [x] (required) **Prepared packages.** — verified: 2026-12-29, Windows workstation.
      Both package hashes and all eight attestations matched the same preparation attempt.
      The updater signature verified against the app’s public key. Windows reported no
      Authenticode signature. The unsigned MSIX matched the production Store identity.
      Microsoft Store delivery is separate.
- [x] (required) **Clean Direct installation.** — verified: 2026-12-29, offline Windows guest.
      All 7,236 runtime files matched. The bundled voice produced a 148,204-byte WAV.
      Six imports reopened after restart. Closing the window stopped the app and server.
- [x] **Proofreading and export.** — verified: 2026-12-29, same installed app.
      The local API saved a correction and recorded the old paragraph in edit history.
      After restart, the corrected sentence and its neighbour reopened together. The text
      export included the change and the original export matched the unedited draft.
- [x] **Backup during shutdown.** — verified: 2026-12-29, same installed app.
      The server finished an accepted write, refused a late write and exited cleanly.
- [x] (required) **Upgrades and independent restores.** — verified: 2026-12-29, offline
      Windows guests. The 2.9.0 library stayed at schema 28. The 2.1.0 and 2.2.0 libraries
      advanced from schemas 16 and 17 to 28. Each independent restore reopened, finished
      a paused narration and passed the Complete portable library checks. The trials
      verified edit history, comments, imported media and external manuscript backups.
      Two 2.2.0 guests stopped responding at different stages, first during installation
      of the previous version and later during the backup test. We retained both guests.
      Only the full repeat on a fresh two-CPU guest and its separate restore count here.
- [x] (required) **Recovery after interruption or failure.** — verified: 2026-12-29, three
      separate offline Windows guests. Each refused installation on a low-space disk,
      preserved the original library across launch failure and rollback, and kept the
      newer profile separate. Interrupted migrations retained the source schema and
      document. The 2.9.0 test used a separate 2.2.0 library to interrupt a real migration
      and checked the unchanged schema 28 library independently.

## After publishing

- [x] (required) **Signed in-app update from Direct 2.9.0.** — verified: 2026-12-29, Windows
      11 guest. About showed an error ID offline, then offered 2.10.0 once connected.
      Install and restart downloaded the update and ran the Complete backup step. We
      disconnected the guest again before restart. The app reopened automatically with
      the 2.10.0 release notes. The server reported 2.10.0 and returned the same document
      ID, both sentences and the bookmark on the second sentence. The reader displayed
      the original note. Proofread exposed Edit current sentence and Export edits.
      Some button names in the in-app notes showed literal Markdown emphasis markers.
- [x] (required) **Public Windows download.** — verified: 2026-12-29, release workstation
      and a separate offline Windows 11 build 26300 guest. The [published installer](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.10.0)
      matched the [certified build promoted by Release](https://github.com/carsonmcrae/ttsnative/actions/runs/52613309861)
      at 432,153,140 bytes with SHA-256
      `a619c143af2912fa08e689b601c31b8aaa6d8819c7ce1ce4c1689c565b1151f9`.
      The checksums, live updater manifest and signature verified. All 7,236 installed
      runtime files matched. Offline synthesis produced a 148,204-byte WAV. Six imports
      reopened after restart and the corrected and original exports passed again.
- [x] (required) **Website and release notes.** — verified: 2026-12-29, after the
      [Pages deployment](https://github.com/carsonmcrae/ttsnative/actions/runs/52615392726).
      Home, installation, downloads and [release notes](https://ttsnative.com/releases/2.10.0/)
      served 2.10.0. Features described proofreading and Select all. Both writing articles
      appeared in the blog index and sitemap with article metadata on their own pages.
      Installer, signature and checksum links returned HTTP 200 for 2.10.0, 2.9.0 and 2.8.0.

## Blockers
