# TTSNative 2.7.0 acceptance

The [candidate build](https://github.com/carsonmcrae/ttsnative/actions/runs/52030591175)
used commit `6aef9c0986c12cf28a36a1c832c5f525eb059d5e`, attempt 1.
The [preservation report](data-preservation.json) identifies the installers and trial results.

## Before release

- [x] (required) **Clean Windows Direct install.** — verified: 2026-12-26, in an offline
      Windows 11 build 26300 guest. All 7,219 installed runtime files matched the inventory.
      Six DOCX and EPUB imports reopened after restart. The app generated a 148,204-byte
      Kokoro WAV offline and closed cleanly. The audio check was automated. Two initial
      guests stopped responding before the test began. The trial ran on a fresh guest
      with two virtual CPUs.
- [x] (required) **Prepared Windows packages.** — verified: 2026-12-26, on the release
      workstation. Both package hashes and eight attestations matched the preparation run.
      The Direct update signature verified against the embedded key. The installer lacks an
      Authenticode signature. The unsigned MSIX matched the production Store identity.
- [x] **Installed backup write drain.** — verified: 2026-12-26, in the clean guest.
      The packaged backend accepted a write, refused a late write and exited cleanly.
- [x] (required) **Direct upgrades and restore.** — verified: 2026-12-26, in offline
      Windows 11 guests. Synthetic libraries from 2.1.0 and 2.2.0 advanced from schemas
      16 and 17 to 28. The 2.6.1 library stayed at 28. All three passed the installed
      upgrade, independent restore and Complete backup checks.
- [x] (required) **Recovery during interrupted updates.** — verified: 2026-12-26, in
      separate offline Windows 11 guests. Each installer refused the low-space target.
      All three sources passed the failed launch and installer rollback checks.
      Interrupted migration preserved the original data. Because 2.6.1 already uses
      schema 28, that guest exercised migration on a separate 2.2.0 library and
      retained the original schema 28 profile.

## After publishing

- [x] (required) **Signed update from Direct 2.6.1.** — verified: 2026-12-26, in a
      Windows 11 guest. The offline check showed an error ID. After reconnecting,
      Check for updates found 2.7.0. Install and restart downloaded the signed update
      and reopened the app with the release notes. The app and server both reported
      2.7.0. Offline again, search opened the original 55-byte document with its
      title, both sentences and the line break intact.
- [x] (required) **Public Windows download.** — verified: 2026-12-26, on the release
      workstation and a separate offline Windows 11 guest. The 432,023,117-byte
      installer matched candidate 1 with SHA-256
      `407d8365506bd2b41bcce88e9215349e121fabaf7ce6e799f8598c271a905502`.
      The checksum, update signature, stable manifest and production attestations
      verified. All 7,219 installed runtime files matched the inventory. The app
      generated a 148,204-byte Kokoro WAV offline and reopened six imports after restart.
      [GitHub release](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.7.0) ·
      [Release workflow](https://github.com/carsonmcrae/ttsnative/actions/runs/52046366436)
- [x] **Website and release notes.** — verified: 2026-12-26, after Pages deployed
      `ac2a88a49e5645850fe67de3d13d27c1ea3cc597`. The homepage, installation guide,
      downloads and release notes returned HTTP 200 and showed 2.7.0. The download page
      retained 2.6.1 and 2.6.0. Installer, checksum and signature links for all three
      versions returned HTTP 200.
      [Release notes](https://ttsnative.com/releases/2.7.0/) ·
      [Pages deployment](https://github.com/carsonmcrae/ttsnative/actions/runs/52047602175)

## Blockers
