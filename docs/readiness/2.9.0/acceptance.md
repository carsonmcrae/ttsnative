# TTSNative 2.9.0 Windows Direct acceptance

The [protected preparation](https://github.com/carsonmcrae/ttsnative/actions/runs/52450744423)
used `v2.9.0-candidate.2` at `89e890e7f2d4f308d26957927560f42f09f73a43`, attempt 1.
The [preservation report](data-preservation.json) binds the installed checks to that build.
Candidate 2 superseded candidate 1 after the Linux test runner gained a virtual audio
output for Firefox. All installed tests below used the new candidate.

## Before release

- [x] (required) **Prepared Windows packages.** — verified: 2026-12-28, Windows workstation.
      The two package hashes and eight attestations matched the same preparation attempt.
      The Direct installer passed verification against the app's updater public key. Windows
      reported no Authenticode signature. The unsigned MSIX matched the production Store
      identity. Store delivery is outside this Direct release.
- [x] (required) **Clean Direct installation.** — verified: 2026-12-28, isolated Windows 11
      build 26300 guest. All 7,236 installed runtime files matched. The bundled voice engine
      produced a 148,204-byte WAV offline. Six imported documents reopened after a restart.
      Closing the native window stopped both desktop and server processes.
- [x] **Backup during shutdown.** — verified: 2026-12-28, same offline installation.
      The installed backup test accepted the in-progress write, refused the late write and
      confirmed that the backend shut down cleanly.
- [x] (required) **Installed upgrades and independent restores.** — verified: 2026-12-28,
      on isolated Windows 11 guests. The 2.8.0 library stayed at schema 28. The 2.1.0
      and 2.2.0 libraries advanced from schemas 16 and 17 to 28. Each restored library
      reopened, completed a paused narration and passed the Complete portable backup checks.
      The VM console was briefly unavailable during shutdown after the 2.8.0 upgrade.
      The independent restore started once the host confirmed that the source was off.
- [x] (required) **Recovery from interrupted updates and failed launches.** — verified:
      2026-12-28, in three separate offline Windows 11 guests. Each refused installation
      on a low-space volume and preserved the original library through launch failure
      and rollback. The newer profiles stayed separate. Interrupted migrations kept the
      original schema and document. The 2.8.0 test exercised a real migration with a
      separate 2.2.0 library and preserved its own schema 28 library.

## After publishing

- [ ] (required) **Signed in-app update from Direct 2.8.0 with the test document intact.**
- [ ] (required) **Public installer, checksums, signature, updater manifest and clean install.**
- [ ] (required) **Website, release notes and retained installer links.**

## Blockers
