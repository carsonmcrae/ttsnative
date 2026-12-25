# TTSNative 2.6.1 acceptance

The [candidate build](https://github.com/carsonmcrae/ttsnative/actions/runs/51671699321)
used commit `5d2c479f8547a4f7168b91602966273526893205`, attempt 1.
The [preservation report](data-preservation.json) identifies the installers and trial results.

## Before release

- [x] (required) **Clean Windows Direct install.** — verified: 2026-12-24, in an offline
      Windows 11 build 26300 guest. All 7,217 installed runtime files matched the inventory.
      The app reopened six DOCX and EPUB imports after restart, produced a 148,204-byte
      Kokoro WAV offline and closed cleanly. The audio check was automated.
- [x] (required) **Prepared Windows packages.** — verified: 2026-12-24, on the release
      workstation. Both package hashes and eight attestations matched the preparation run.
      The Direct updater signature verified with the embedded key. The installer lacks an
      Authenticode signature. The unsigned MSIX matched the production Store identity.
- [x] **Installed backup write drain.** — verified: 2026-12-24, on the clean guest.
      The packaged backend accepted a write, refused a late write and exited cleanly.
      The guest console showed the dispatcher hashes omitted from the serial log.
      They matched the trial files and the recovery check exited with code zero.
- [x] (required) **Direct upgrades and restore.** — verified: 2026-12-24, in offline
      Windows 11 guests. Libraries from 2.1.0 and 2.2.0 advanced from schemas 16 and 17
      to 28. The 2.6.0 library stayed at 28. Each source passed the installed upgrade,
      independent restore and Complete backup checks. For 2.6.0, the comparison includes
      paragraph indentation. The initial legacy comparison removed this field from
      one side, so we repeated the trial with the full document on both sides.
- [x] (required) **Recovery during interrupted updates.** — verified: 2026-12-24, in
      separate Windows 11 guests. Low space, failed launch and installer rollback checks
      passed for all three sources. Interrupting migration preserved the original data.
      Since 2.6.0 already uses schema 28, its trial exercised interruption on a separate
      2.2.0 library and verified that the original schema 28 library remained intact.

## After publishing

- [ ] (required) **Direct app update.** Update the public 2.6.0 installation through the
      app, then verify that 2.6.1 reopens the fixture library.
- [ ] (required) **Public Windows download.** Verify the download, checksum, signature
      and updater manifest against the certified installer and perform a clean install.
- [ ] **Website and release notes.** Verify the homepage, installation guide, release
      notes and retained Windows downloads after Pages deploys.

## Blockers

- [x] **Published 2.6.0 startup during automated setup.** — verified: 2026-12-24,
      Defender reported `Behavior:Win32/SuspClickFix.G2` when the test harness launched
      the 2.6.0 backend. The result repeated with intelligence version 1.467.152.0.
      The executable matched the Python interpreter in both runtime inventories.
      The same installation opened from Start. The fresh upgrade and restore trials
      passed with real-time protection enabled and the test media opened through
      File Explorer. No exclusions were added. The cause of the detection remains
      unconfirmed. This trial did not reproduce the reported CUDA playback problem.
