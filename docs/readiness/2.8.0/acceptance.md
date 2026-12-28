# TTSNative 2.8.0 acceptance

The [candidate 2 build](https://github.com/carsonmcrae/ttsnative/actions/runs/52191432083)
used commit `f234931855acd0f86c8ba7b9cdf2aecf0cc68011`, attempt 1.
The [preservation report](data-preservation.json) records the package hashes and trial results.
Candidate 1 was superseded after the release validator gained the 2.7.0 schema record.
All installed trials below used candidate 2.

## Before release

- [x] (required) **Clean Windows Direct install.** — verified: 2026-12-27, in an offline
      Windows 11 build 26300 guest. All 7,233 runtime files matched the inventory. Bundled
      Kokoro generated a 148,204-byte WAV in an automated offline check. Six DOCX and EPUB
      imports reopened after restart. The app and backend closed cleanly.
- [x] (required) **Prepared Windows packages.** — verified: 2026-12-27, on the release
      workstation. Both package hashes and eight attestations matched the candidate run.
      The Direct update signature verified against the app’s public key. The installer
      lacks an Authenticode signature. The unsigned MSIX matched the production Store identity.
- [x] **Installed backup write drain.** — verified: 2026-12-27, in the clean guest.
      Windows closed the first test’s connection while the client waited for the late write
      response (WinError 10053). A repeat on the same installation with unchanged test media
      received the shutdown response. The backend exited cleanly. The final Complete archive
      contained the admitted write and excluded the refused write.
- [x] (required) **Direct upgrades and restore.** — verified: 2026-12-27, in offline
      Windows 11 guests. The synthetic 2.1.0 and 2.2.0 libraries advanced from schemas
      16 and 17 to 28. The 2.7.0 library stayed at schema 28. Each passed the installed
      upgrade, independent restore and Complete portable backup checks.
- [x] (required) **Recovery during interrupted updates.** — verified: 2026-12-27, in
      separate offline Windows 11 guests. Each low-space install was refused. Failed
      launch recovery and rollback preserved the original libraries and the newer profiles.
      Interrupted migrations preserved the original schema and document. The 2.7.0 guest
      needed a restart before testing began. It used a separate 2.2.0 library to exercise
      a real migration and retained its original schema 28 library.

## After publishing

- [ ] (required) **Signed update from Direct 2.7.0.**
- [ ] (required) **Public Windows download.**
- [ ] **Website and release notes.**

## Blockers
