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

- [ ] (required) **Direct app update.** Verify the published 2.4.0 app offers 2.5.0, accepts the
      signed update after consent, and reopens the same synthetic library.
- [ ] (required) **Public Windows download.** Download the installer through the live site,
      compare its hash with the published manifest and tested candidate, and install it in a clean
      Windows guest.
- [ ] **Website and release notes.** Verify the live home, download, and release history show
      2.5.0 and link to the working release.

## Blockers

No unresolved direct-release blocker remains in the recorded acceptance. The exact production
commit must pass the release gate before tagging.
