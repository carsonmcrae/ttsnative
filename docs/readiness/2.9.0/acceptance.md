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

- [x] (required) **Signed in-app update from Direct 2.8.0.** — verified: 2026-12-29,
      in a Windows 11 guest with the public 2.8.0 installer. The offline check showed
      an error ID. Once connected, About offered 2.9.0. The app downloaded the update,
      ran the Complete backup step, installed and reopened with the new release notes.
      No manual retry was needed. About reported 2.9.0 for the app and server. Offline
      again, search reopened the 62-byte test document with its title, both sentences
      and line break intact. This exercised the updater in 2.8.0.
- [x] (required) **Public Windows download.** — verified: 2026-12-29, on the release
      workstation and a separate offline Windows 11 build 26300 guest. The 432,064,694-byte
      installer matched candidate 2 with SHA-256
      `5012f18db9f81514a12b3d8b8efd49912990a01e7c3c0f3b755a5f09357d2414`.
      The published checksums, updater manifest and signature verified. All 7,236 installed
      runtime files matched. Automated offline synthesis produced a 148,204-byte WAV.
      Six imports reopened after restart.
      The [first publication attempt](https://github.com/carsonmcrae/ttsnative/actions/runs/52465302894)
      stopped before publication when npm could not identify the mobile workspace version.
      [Workflow recovery](https://github.com/carsonmcrae/ttsnative/actions/runs/52468289645)
      used [the packaging fix](https://github.com/carsonmcrae/ttsnative/pull/220) and the
      [original 2.9.0 tag](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.9.0).
- [x] (required) **Website and release notes.** — verified: 2026-12-29, after the
      [Pages deployment](https://github.com/carsonmcrae/ttsnative/actions/runs/52470027824).
      The home, installation, download and [release notes](https://ttsnative.com/releases/2.9.0/)
      pages served 2.9.0. Features described the shared narration volume control. Installer,
      signature and checksum links returned HTTP 200 for 2.9.0, 2.8.0 and 2.7.0.

## Blockers
