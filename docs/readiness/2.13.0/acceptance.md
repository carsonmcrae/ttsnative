# TTSNative 2.13.0 Windows acceptance

[Protected preparation](https://github.com/carsonmcrae/ttsnative/actions/runs/53235268868)
built `v2.13.0-candidate.2` from `1b7084606973c0a813727abd62ef458101f2c1aa` on attempt 1.
Candidate 1 used an annotated tag and was excluded before installation. All package evidence
below comes from the lightweight candidate 2 tag.
[Inference and browser tests](https://github.com/carsonmcrae/ttsnative/actions/runs/53233334503)
passed on that same commit. The trials used synthetic files. Audio checks were automated.
No listening or physical phone test was performed.

## Before release

- [x] (required) **Windows packages.** — verified: 2027-01-02 UTC. Both package hashes and
      all eight attestations matched the preparation run. The updater signature verified with
      the built-in public key. The Direct installer has no Authenticode signature. The inventories
      contained 6,758 Direct files and 6,741 Store files with Python 3.12.16 and uv 0.13.8.
- [x] **Large EPUB in a browser.** — verified: 2027-01-02 UTC with the release build in
      Chromium. The prompt reported 4,062,470 characters. Skipping left the library count
      unchanged. Choosing sections 42 and 3 reopened in the order 3 then 42. Importing the
      whole book reopened all 42 sections. Both source downloads matched the original bytes.
- [x] (required) **Clean Direct installation.** — verified: 2027-01-02 UTC on Windows 11
      in a fresh offline guest. All 51 checks passed, including runtime inventory, the
      bundled voice, EPUB and Word imports, and export pause and resume. During shutdown
      the server completed an accepted write, refused a later write and exited cleanly.
- [x] (required) **Installed large EPUB and restored library.** — verified: 2027-01-02 UTC
      in an offline Windows 11 guest. The installed 2.12.0 app rejected the synthetic book
      at the text threshold. After upgrading, the installed 2.13.0 server returned a review
      without saving a document. Both the selection and the whole book imported. An edit and
      undo succeeded on the full book. A native restart and an independent Complete backup
      restore preserved the earlier sample, both new entries and the two byte-identical originals.
- [x] (required) **Upgrades and independent restores.** — verified: 2027-01-02 UTC on
      Windows 11. The [preservation report](data-preservation.json) covers upgrades from
      2.12.0, 2.1.0 and 2.2.0. All nine inventory comparisons matched for each original,
      upgraded library and independently restored Complete backup. The restored libraries
      reopened and finished paused exports. Separate restores checked edits, comments,
      original text and imported audio. We kept the earlier libraries intact.
- [x] (required) **Recovery after interruption or failure.** — verified: 2027-01-02 UTC
      in disposable Windows guests for all three sources. Installation stopped on a disk
      with insufficient space. Each trial recovered from an interrupted migration and a
      failed launch, and reopened an isolated earlier copy without replacing newer data.
      The 2.12.0 source already used schema 28, so its interruption check used a separate
      2.2.0 library on schema 17.

The virtual clock stalled during startup of the 2.1.0 failure trial. We resumed the guest
and launched the fixture once the desktop was ready. All failure checks then ran to completion.

## After publishing

- [x] (required) **Signed in-app update from Direct 2.12.0.** — verified: 2027-01-02 UTC
      on Windows 11. Settings showed an offline error while disconnected. After reconnecting,
      the app offered 2.13.0. **Install and restart** started a Complete backup, installed
      the public release and reopened the app with the 2.13.0 notes. The running server
      reported 2.13.0. The same document ID returned both sentences, the bookmark and the
      saved pronunciation. The notes displayed literal Markdown asterisks around two button
      names.
- [x] (required) **Public Windows download.** — verified: 2027-01-02 UTC. The
      [published installer](https://github.com/carsonmcrae/ttsnative/releases/tag/v2.13.0)
      matched the tested candidate and public SHA-256 checksum. The updater signature
      verified. A fresh offline Windows 11 guest passed all 51 checks, including installation,
      launch, verification of 6,758 runtime files, generation of a 148,204-byte WAV and
      shutdown of the desktop and backend processes.
- [x] (required) **Published website.** — verified: 2027-01-02 UTC after the
      [Pages deployment](https://github.com/carsonmcrae/ttsnative/actions/runs/53246636241).
      The home, install, download and release pages showed 2.13.0. Features and the audiobook
      guide explained large file review and chapter selection. The download page linked the
      installers, signatures and checksums for 2.13.0, 2.12.0 and 2.11.0.

## Blockers

- [x] **Candidate tag format.** — verified: 2027-01-02 UTC. The first preparation used an
      annotated tag. The verifier rejected it. A fresh build on the required lightweight tag
      passed the provenance checks. The installed trials used only the second build.
- [x] **Restore location in the EPUB test.** — verified: 2027-01-02 UTC. Activating the
      synthetic restore moved the original data directory with the archived copy inside it.
      The final test looked for the archive at its previous location. A read-only check of
      the retained upgrade, archived copy and activated copy found three separate databases.
      Each passed SQLite's integrity quick check and held the same document IDs with 42,
      two and one sections respectively.
