# TTSNative 2.5.0 acceptance

The Windows installer tested here is from `v2.5.0-candidate.2` at
`e7d32fb0831f1bdc56925cd2820a887c75e5a7e6`, run `47035987919`, attempt 1.
The [preservation record](data-preservation.json) identifies the exact artifacts and the linked
Windows receipts. [Candidate build](https://github.com/carsonmcrae/ttsnative/actions/runs/47035987919)

## Before release

- [x] (required) **Windows direct upgrades and restore.** — verified: 2026-12-03, in disposable
      offline Windows 11 guests, the exact direct installer upgraded published 2.4.0, 2.1.0, and
      2.2.0 libraries from schemas 20, 16, and 17 to schema 25. The installed app reopened the three
      libraries and separately restored each portable backup. The trials checked document and
      manuscript data, comments, voice data, library settings, and export records. Export jobs resumed
      after recovery and produced decoded WAVs of 151, 155, and 148 seconds respectively.
- [x] (required) **Recovery during an interrupted update.** — verified: 2026-12-03, in the same
      disposable Windows lab, each source version passed checkpoint failure, launch failure, low
      disk space, and supported rollback checks. The separate 2.1.0 trial kept the schema-25 profile
      intact through binary replacement and 2.5.0 reinstall, then opened a separate compatible
      schema-16 recovery copy in 2.1.0. The historical 2.1.0 silent installer can replace newer
      binaries. Its original in-place failure remains in the evidence. Follow the
      [recovery guide](../../guides/data-safety.md) when returning to an older version.
- [x] (required) **Windows release artifacts.** — verified: 2026-12-03, on the release workstation,
      both prepared Windows packages matched the attested candidate run. The direct installer
      verified against the production updater key. The unsigned MSIX matched the production
      Microsoft Store package identity. Microsoft certification covers Store delivery separately.
- [x] **Candidate source checks.** — verified: 2026-12-03, GitHub CI, Desktop, and CodeQL passed on
      the candidate source commit. The release workflow checks CI, Desktop, CodeQL, and Inference &
      E2E again on the exact production tag commit.
      [CI](https://github.com/carsonmcrae/ttsnative/actions/runs/47035763496) ·
      [Desktop](https://github.com/carsonmcrae/ttsnative/actions/runs/47035763480) ·
      [CodeQL](https://github.com/carsonmcrae/ttsnative/actions/runs/47035763499)

## After publishing

- [x] (required) **Direct app update.** — verified: 2026-12-03, on disposable Windows 11 build 26300. The published 2.4.0 app offered the signed 2.5.0 update in Settings → About.
      After Install and restart, the app reopened automatically and matched the executable from the
      certified installer. The same process reopened the original library offline. The fixture
      content, voice recording, completed export, and closed-profile backup database matched their
      pre-update hashes.
- [x] (required) **Public Windows download.** — verified: 2026-12-03, on a separate disposable
      Windows 11 build 26300 guest with networking disabled. The website download was 431,385,624
      bytes and matched the published manifest and certified installer SHA-256
      `9445d4de542d9d2022ea99b1649604c5a71904d6e6c622bef16dc673c141461c`.
      The app installed as 2.5.0, started its local server, and opened an empty Library.
      The wrapper flagged a change to the parent VirtualBox configuration. The only change was the
      linked clone's disk-registration entry. The guest receipt, media hashes, and source snapshot
      were verified independently.
- [x] **Website and release notes.** — verified: 2026-12-03. The home, download, and 2.5.0 release
      pages served 2.5.0 and linked to the exact published installer. The updater manifest matched
      the certified installer and detached signature.
      [Home](https://ttsnative.com/) · [Download](https://ttsnative.com/install/) ·
      [Release notes](https://ttsnative.com/releases/2.5.0/) ·
      [Pages deployment](https://github.com/carsonmcrae/ttsnative/actions/runs/47129955272)

## Blockers

The production release passed its readiness gate.
[Release workflow](https://github.com/carsonmcrae/ttsnative/actions/runs/47128291633)
