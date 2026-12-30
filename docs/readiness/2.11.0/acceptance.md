# TTSNative 2.11.0 Windows Direct acceptance

The [protected preparation](https://github.com/carsonmcrae/ttsnative/actions/runs/52664201001)
built `v2.11.0-candidate.1` at `f5efd25841b27ff7cf627a6ff73e7555878bb526` on attempt 1.
The [preservation report](data-preservation.json) records the full Windows trial.
The [browser and inference run](https://github.com/carsonmcrae/ttsnative/actions/runs/52664204712)
covered the same commit. The installed checks below used synthetic data in isolated
Windows 11 build 26300 guests. Audio checks were automated; nobody judged the sound by ear.

## Before release

- [x] (required) **Prepared packages.** — verified: 2026-12-29, Windows workstation.
      Both package hashes and all eight attestations matched the same preparation attempt.
      The updater signature verified against the app’s public key. Windows reported no
      Authenticode signature. Microsoft Store delivery is separate.
- [x] (required) **Clean Direct installation.** — verified: 2026-12-29, offline Windows guest.
      All 6,756 runtime files matched. The bundled voice produced a 148,204-byte WAV.
      Six imports reopened after restart. Closing the window stopped the app and server.
- [x] (required) **Exact sounds for a name.** — verified: 2026-12-29, same installed app.
      The local API took the IPA for “DHOV” apart and suggested “doave” for cloned voices.
      After the rule was saved, the bundled voice’s audio for the same sentence changed.
      The sounds and the spelling were still there after restart. Cloned voices were not
      part of this trial.
- [x] **Proofreading and export.** — verified: 2026-12-29, same installed app.
      A saved correction kept the old paragraph in edit history. After restart, the corrected
      sentence and its neighbour reopened together. The text export included the change and
      the original export matched the unedited draft.
- [x] **Backup during shutdown.** — verified: 2026-12-29, same installed app.
      The server finished an accepted write, refused a late write and exited cleanly.
- [x] (required) **Upgrades and independent restores.** — verified: 2026-12-29, offline
      Windows guests. The 2.10.0 library stayed at schema 28. The 2.1.0 and 2.2.0 libraries
      advanced from schemas 16 and 17 to 28. Each independent restore reopened, finished
      a paused narration and passed the Complete portable library checks. The trials
      verified edit history, comments, imported media and external manuscript backups.
- [x] (required) **Recovery after interruption or failure.** — verified: 2026-12-29, three
      separate offline Windows guests. Each refused installation on a low-space disk,
      preserved the original library across launch failure and rollback, and kept the
      newer profile separate. Interrupted migrations retained the source schema and
      document. The 2.10.0 test used a separate 2.2.0 library to interrupt a real migration
      and checked the unchanged schema 28 library independently.

Three guests stopped responding during these trials, each with its Windows clock stopped and one
processor busy. Two froze before any trial script started: the independent restore for 2.2.0 and
the first failure test from 2.10.0. The second attempt at that failure test froze while the
published 2.10.0 app was starting, before the candidate had been installed. All three were running beside
another guest. We retained the guests. Only the complete repeats on fresh guests count here. The counted
failure test from 2.10.0 ran with no other trial guest on. Windows gave its small test drive the
letter D:, so the prepared start command missed the trial disc. We started the same verified
script from E: in that guest before anything else had run.

## After publishing

- [ ] (required) **Signed in-app update from Direct 2.10.0.** The installed 2.10.0 finds, verifies
      and installs 2.11.0, reopens by itself and keeps its library.
- [ ] (required) **Public Windows download.** The published installer matches the certified build and
      installs on a clean Windows guest.
- [ ] (required) **Website and release notes.** Home, installation, downloads, release notes and the
      pronunciation guide show 2.11.0, and the installer links work.

## Blockers
