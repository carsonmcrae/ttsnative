# Included books acceptance

Active Development owns these checks, coordinates the maintainer's tag creation, and records the
exact installer, Windows version, catalog tag and results in the integrated acceptance record.

## Before release

- [ ] **Verify the catalog tag target before creation.** Record the exact post-merge `main` commit
      and verify the EPUB committed at `apps/server/src/ltts/library/works/world-english-bible.epub`.
      It must be 2,409,829 bytes with SHA-256
      `af9d497d6361b69dbce6ff297ab85df5e494521df165ff8f038828b2429fc686`.
- [ ] **Create the protected catalog tag.** The maintainer creates and pushes `v2.6.0-books.1` on
      the verified commit. Confirm the public tag resolves to that same commit. Protected tags
      stay at their original commits and are used only once. Preserve all existing catalog tags,
      including `v2.3.0`, for older installations.
- [ ] **Verify all public book downloads before accepting the Windows candidate.** Require 26/26
      successful public downloads with exact byte counts and SHA-256 checksums. Record the
      verifier output using the [release guide](../../../guides/release-process.md#book-catalog-downloads).
      Active Development decides whether to automate this gate in candidate preparation. Until
      then, require the recorded manual verification before accepting the candidate. The final
      publication workflow repeats the check.
- [ ] **Fresh Windows installation.** Open the World English Bible Updated through Explore in a
      fresh installed Windows app. Confirm the request goes to the protected catalog tag and the
      2,409,829-byte EPUB matches SHA-256
      `af9d497d6361b69dbce6ff297ab85df5e494521df165ff8f038828b2429fc686`.
- [ ] **Upgrade preservation.** Upgrade an existing installation with books and personalization.
      Verify titles, reading positions, bookmarks, edits, favorites, tags and collection memberships.
- [ ] **Offline reading and original-file export.** Remove only the cached EPUB. Disconnect from
      the network, reopen the same book and export its **Original imported file**. Verify the export
      matches the catalog hash and the library copy and personal data remain intact.
- [ ] **Re-download.** Reconnect, restore the same edition's cached EPUB, and verify the library
      identity, reading position and personalization remain intact.
- [ ] **Actual package size.** Record the installer file size and total installed application size
      for the candidate and comparison baseline. Measure application files before the first book
      download. Record the separate book data size after downloading.
- [ ] **Narration and memory.** Include the Bible in the integrated memory investigation. Check
      initial import, open and reopen, chapter navigation, extended narration, seeking and stopping,
      switching documents, and memory recovery after closing the reader. The edition has 1,402
      chapters, 52,845 segments, 940,111 words and 4,921,093 extracted characters before joining.
- [ ] **Deletion compatibility and phone restrictions.** Confirm legacy authenticated clients
      can still delete ordinary imported documents. Verify paired phones are refused when trying
      to delete documents or manage book downloads, and that combined book-and-cache removal
      requires host authorization.

## Focused browser evidence

These screenshots are from the focused desktop and compact Chromium review. A short real Kokoro
playback run covered starting in an arbitrary chapter, the John 3 to John 4 transition, and
continuing playback while the separate cached EPUB was removed.

- [Explore and original cover](01-explore-world-english-bible.png)
- [Contents filtered to John 3](02-contents-john-3.png)
- [In-book passage search](03-search-john-3-passage.png)
- [Compact Contents filter for Revelation 22](04-compact-contents-revelation-22.png)
- [Cached EPUB removal during playback](05-remove-cached-epub-while-playing.png)

See [deferred storage design](../../../architecture/included-book-storage.md) for the measured
storage examples and alternatives that require separate approval.
