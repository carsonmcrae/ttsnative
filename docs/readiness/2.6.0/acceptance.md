# TTSNative 2.6.0 acceptance

The clean and upgrade trials use the Direct installer from `v2.6.0-candidate.3` at
`48dcf11347b116b5cf04948548674b853c2ec5c5`, run `51361168580`, attempt 1.
[Data-preservation report](data-preservation.json) ·
[Candidate build](https://github.com/carsonmcrae/ttsnative/actions/runs/51361168580)

## Before release

- [x] (required) **Clean Windows Direct install.** — verified: 2026-12-23, on a disposable offline
      Windows 11 build 26300 guest. The exact installer registered 2.6.0. All 7,215 installed runtime
      files matched the attested inventory. The app imported and reopened six DOCX and EPUB fixtures
      after restart, generated a 148,204-byte Kokoro WAV offline, and closed the desktop and backend.
- [x] (required) **Prepared Windows packages.** — verified: 2026-12-23, on the release workstation.
      Both package hashes and all eight build attestations matched the same preparation run and
      attempt. The Direct installer verified against the built-in updater key. The unsigned MSIX
      matched the production Store package identity.
- [x] **Installed backup write drain.** — verified: 2026-12-23, with the packaged backend on the
      offline Windows 11 guest. The backend committed an admitted write, refused a write submitted
      after the shutdown drain began, and exited cleanly. The verified Complete archive retained the
      admitted write.
- [x] (required) **Direct upgrades and restore.** — verified: 2026-12-23, on separate disposable
      offline Windows 11 guests. The exact installer upgraded published 2.5.0, 2.1.0 and 2.2.0
      libraries from schemas 25, 16 and 17 to schema 28. All nine legacy inventories matched in
      each upgrade and restore. On independent restore guests, the installed app reopened the
      original recording and finished WAV and resumed the saved export to valid 24 kHz PCM.
      Each modern Complete backup reopened its edit history, anchored comments, original file,
      media and the document saved after the preliminary backup. All 11 modern inventory digests
      matched the prepared restore for each source.
- [x] (required) **Recovery during interrupted updates.** — verified: 2026-12-23, on separate offline
      Windows 11 guests for all three historical versions. The candidate refused the low-capacity
      disk without changing the published install. Stopping the disposable process at the migration
      checkpoint preserved the original data, and a restart reached schema 28. After a deliberate
      missing-backend launch failure, restoring the exact backend reopened the original document.
      The earlier installer reopened a separate compatible copy, and both profiles remained intact.
- [x] **Connected normal launch and CPU pack setup.** — verified: 2026-12-23, in a separate
      disposable Windows 11 guest with Microsoft Defender enabled. The exact installation opened
      and reopened from its normal Windows shortcut. A fresh Chatterbox CPU setup matched the
      installed worker lock and rendered normal and synthetic cloned speech as 24 kHz PCM. The
      Defender log contained zero events associated with the package or the app.
- [x] **Candidate source checks.** — verified: 2026-12-23, GitHub Actions completed CI, Desktop,
      CodeQL, and Inference & E2E on the exact candidate commit. The fresh CI run passed the
      Windows, Linux and macOS server jobs.
      [CI](https://github.com/carsonmcrae/ttsnative/actions/runs/51374127788) ·
      [Desktop](https://github.com/carsonmcrae/ttsnative/actions/runs/51360885813) ·
      [CodeQL](https://github.com/carsonmcrae/ttsnative/actions/runs/51360885782) ·
      [Inference & E2E](https://github.com/carsonmcrae/ttsnative/actions/runs/51361468584)

## After publishing

- [ ] (required) **Direct app update.** Install the published, signed 2.5.0 to 2.6.0 in-app update.
      Confirm the desktop reopens and the trial library and verified backup remain available.
- [ ] (required) **Public Windows download.** Verify the public checksum, detached signature and
      matching Direct installer, then install that public download in a separate disposable account.
- [ ] **Website and release notes.** Verify the live home, install, older downloads, and 2.6.0
      release-note pages.

## Blockers

The required Direct artifact, installation, upgrade, and preservation checks passed.

## Supplementary checks

Kokoro produced audio offline during the clean Direct trial. The Chatterbox CPU pack produced
default and cloned audio in the connected trial. Its separate disconnected retry is in progress.
The Microsoft Store private flight has a separate installation and upgrade record.
