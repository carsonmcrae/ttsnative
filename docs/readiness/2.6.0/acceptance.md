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

- [x] (required) **Direct app update.** — verified: 2026-12-23, on a disposable Windows 11 guest.
      Published 2.5.0 found 2.6.0 through the stable updater. The app created and verified a Complete
      schema-25 backup. A copy of the ZIP was saved before the signed update. The desktop reopened
      as 2.6.0. With networking disconnected, the original document opened with its original text,
      and the app verified the same archive's database and file checksums again.
- [x] (required) **Public Windows download.** — verified: 2026-12-23, on the release workstation
      and a separate clean, offline Windows 11 guest (build 26300). The 432,983,852-byte GitHub EXE
      matched candidate.3 and the published SHA-256
      `d65cb839bba1cac7039533ed88020851cfb34a5f66c3ae244c04af21b811c407`. The detached updater
      signature, stable manifest, and production build attestations verified. The installer
      registered 2.6.0, all 7,215 runtime files matched the certified inventory, six DOCX/EPUB
      fixtures reopened after restart, and Kokoro produced a 148,204-byte WAV offline.
      [GitHub release](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.6.0) ·
      [Production Release workflow](https://github.com/carsonmcrae/ttsnative/actions/runs/51405498449)
- [x] **Website and release notes.** — verified: 2026-12-23, on the public site after the Pages
      deployment from `669eb664a25ebe5b7b7af421198d45039ad8b289`. The canonical homepage, install
      and download pages, and 2.6.0 notes returned HTTP 200. Downloads led with 2.6.0 and retained
      2.5.0 and 2.4.0. The versioned Windows download, checksum, and signature links worked for all
      three releases.
      [Release notes](https://ttsnative.com/releases/2.6.0/) ·
      [Pages deployment](https://github.com/carsonmcrae/ttsnative/actions/runs/51407512319)

## Blockers

The required Direct artifact, installation, upgrade, and preservation checks passed.

## Supplementary checks

Kokoro produced audio offline during the clean Direct trial. The Chatterbox CPU pack produced
default and cloned audio in the connected trial. Its separate disconnected retry is in progress.
The Microsoft Store private flight has a separate installation and upgrade record.
