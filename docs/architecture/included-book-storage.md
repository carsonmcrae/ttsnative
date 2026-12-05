# Included-book storage and deferred space-saving options

The current **Remove download** action clears the optional cached EPUB. The library document and
its retained original, reading text, progress, bookmarks, edits, and organization remain available.
**Remove from library** deletes the document, its personalization and any matching catalog cache
file after confirmation. **Hide from Explore** only changes the catalog listing. This document
records proposals for later review. Each proposal requires its own implementation and acceptance work.

Catalog identities, preset anchors, portable backups and recovery are described in the existing
design and recovery guides. [Literary library architecture](literary-library.md),
[Data safety guide](../guides/data-safety.md)

## Current storage and measurements

| Layer                            | What it contains                                                                                        | Current behavior                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Installation EPUB                | Catalog EPUBs shipped with a distribution that bundles them                                             | Part of the installation. Settings lists their size separately from the user data directory.                          |
| Download cache                   | Checksum-verified EPUBs downloaded from the catalog                                                     | Removable per book or in bulk. Removing a cache file leaves the library copy intact.                                  |
| Retained original                | Exact imported EPUB bytes in `document_sources`                                                         | Used by Download original and carried by a database backup. Ordinary imported files use the same retention contract.  |
| Reading text and personalization | Extracted segments and section structure, edits, indexes, progress, bookmarks and other related records | Stored in SQLite. Storage separates live segment text, retained originals and edit history from other database space. |
| Narration                        | Generated clips in the audio cache and completed export files                                           | Audio cache cleanup follows its own policy. Completed exports are separate user files.                                |

An on-demand download leaves a verified cache file that Explore can reuse independently of its
library document. Import then retains another copy of the exact same EPUB so the library can serve
the original, work offline and back up the source. Those capabilities explain the two current
copies. An installed edition has an installation asset in place of the download cache when read
directly from the package. Older library records can retain their reading text without a source
BLOB.

The following isolated on-demand imports measured file lengths and the live UTF-8 reading payload.
For each book, the optional file was present after import and absent after **Remove download**. The
other two columns had the same values before and after that action. Values are bytes.

| Book                                 | Cached EPUB after import | Cached EPUB after removal | Retained EPUB after removal | Reading text after removal |
| ------------------------------------ | -----------------------: | ------------------------: | --------------------------: | -------------------------: |
| The Time Machine                     |                   84,533 |                         0 |                      84,533 |                    178,082 |
| A Christmas Carol                    |                   70,854 |                         0 |                      70,854 |                    159,167 |
| World English Bible, Updated Edition |                2,409,829 |                         0 |                   2,409,829 |                  4,929,460 |

The Bible fixture's SQLite file grew from 466,944 to 27,078,656 bytes on import, an increase of
26,611,712 bytes. It stayed at 27,078,656 bytes when the cache file was removed. After a separate,
permanent library deletion, SQLite reported 15,818,752 bytes in reusable pages without a reduction
in database file length. These are fixture-specific values. The database file also holds indexes,
personalization, structural overhead and free pages. WAL files and filesystem allocation can change
independently, so measure them separately when comparing real disk use. [SQLite on free pages and
database size](https://www.sqlite.org/lang_vacuum.html)

## One verified source per edition

The simplest first experiment keeps the retained SQLite EPUB as the library's exact source. Stage and
verify bytes as today, commit the document and source, and release the staging file after the commit.
An original file request would continue to stream the retained bytes and return the same digest.
Review the current independent cache behavior before adopting this design. The separate file lets a
user remove a document and later import it without fetching the edition again. A single-copy policy
would need to define what happens for cached titles without a library entry and for a document that
is older than the currently offered edition.

An external content-addressed store is another option if the data justifies a larger change. A
verified file keyed by SHA-256 could serve multiple references from the catalog and library. Publish
it with a validated temporary file and atomic rename before committing references, then tolerate
orphaned complete files until safe recovery. Account for active readers of the source, concurrent
imports, and jobs. Only collect a file after every owner and lease has released it. The retained
original API and a restored portable backup must still return the exact verified bytes, even after
an edition update or when the catalog server is unavailable. An external store would require a
versioned backup manifest, integrity checks and an offline restore path for its referenced objects.

In either experiment, enumerate existing sources by digest and ownership before migrating. Verify
both files before treating them as duplicates, and preserve legacy entries, edits and any distinct
edition. Treat a failed migration as resumable. Keep ordinary user uploads and their original-file
contract outside the experiment. An explicit decision on exact source retention is required before
changing the current storage and export guarantees.

## Dehydrate and hydrate reading data

A separate, optional operation could release extracted reading payload while keeping the book and
its personalization in My Library. Keep the document ID and references stable throughout. Retain the
verified EPUB for offline restoration and export, plus the work and edition IDs, source digest,
catalog text version, and a reconstruction record. The catalog's existing identifiers tell us which
text shipped. A separate recipe must identify the extractor, normalization, segmentation, formatting
and cleanup behavior needed to rebuild the stored representation.

Before discarding a derived representation, prove that the recipe reconstructs the exact baseline
chapter order, section boundaries, paragraph IDs and segment positions. Current bookmarks and
progress refer to segment indexes. Edits, comments, styles, casts, music, effects and other metadata
also depend on reading anchors. Store original anchors and the user-authored changes, including
edits and their history, in durable records before removing any referenced rows. Preserve favorites,
tags, folders and collection memberships, pronunciation and voice choices, custom presentation,
presets, notes, and any other user-created or user-selected data. Audit foreign keys and API readers
to find dependencies on segment rows before deciding what can be dropped. Use a dedicated state
transition that preserves dependent rows and leaves the existing delete-document contract intact.

Use the saved recipe and exact edition to rebuild into a staging representation. Validate chapter
and segment fingerprints, then replay edits in order with precondition hashes and validate all
referenced anchors. Publish the derived rows atomically under the original document ID. If an older
recipe is unavailable, keep a compressed canonical baseline or leave that version materialized.
Keep ambiguous or unresolved anchors visible for review and preserve the source and user state on
failure. A newer edition or newly segmented output needs a separate, explicit migration with anchor
validation. Re-fetching an edition by title would be insufficient.

An opt-in download-on-demand state could also release the retained EPUB after preserving that same
reconstruction record and user data. Store the edition's protected download URL, exact length and
SHA-256 alongside its identities. On demand, verify a fresh copy against those pins before
reconstruction. An unreachable edition leaves the book and its personal data in place for retry.
This option would require online access before reading or exporting the original again. A portable
backup would need to state whether it includes the exact EPUB or depends on the remote edition.
Changing those offline and backup guarantees requires separate approval.

The library and its organization remain browsable while reading content is dehydrated. Opening,
in-book search, original-file downloads, sharing, and exports each need an explicit contract about
which representation they require. Original-file download can use the retained source directly.
Reading, in-book search and reading-based exports would hydrate from the exact retained edition.
Global search would need to disclose which books have searchable text or retain a deliberately
bounded index. A dehydrate request must coordinate with active reading sessions, playback, paired
devices, and background export or edit jobs. Repeated operations and interrupted hydration should
leave one consistent representation and preserve all user data. Keep completed exports independent
of this lifecycle. Cache eviction for generated speech should continue through its own controls.

The tradeoff is repeat extraction and validation time in exchange for releasing rebuildable text.
The retained EPUB, annotations and any required historic baseline would continue occupying storage.
The design needs evidence that the resulting savings are worthwhile for both ordinary books and long
works like the Bible. SQLite page reuse would still apply to removed rows.

## Optional database optimization

File cleanup and database optimization solve different parts of the storage problem. Keep library
operations independent of compaction. An optional host-only **Optimize library database** action
would need explicit user confirmation, a verified backup, a maintenance window and enough temporary
disk space. Preview measured database and WAL lengths and reusable bytes, using `freelist_count`
times `page_size` for the latter. An estimate of reclaimed space is separate from verified file sizes
after the operation. [SQLite PRAGMA reference](https://www.sqlite.org/pragma.html#pragma_freelist_count),
[SQLite write-ahead logging](https://www.sqlite.org/wal.html)

A later implementation could evaluate `VACUUM INTO` to stage and validate a compact copy while the
original remains available for rollback. Quiesce writers and readers before taking the final
snapshot and exchanging the active database. Validate integrity and foreign keys and account for
WAL/SHM handling and Windows file locks. Budget space for both copies and the backup, then verify
that the compacted library reopens and the original can be restored. Confirm that no durable
reference depends on an implicit SQLite row ID, which a rebuild can change. Compaction would run
only on explicit request. [SQLite VACUUM reference](https://www.sqlite.org/lang_vacuum.html)

## Scaling and acceptance evidence

With the current design, each downloaded and imported book can add two EPUB-sized payloads plus
extracted text, edit history and indexes. An unimported catalog entry adds no library content.
Catalog listing and included-book storage scans iterate over the catalog; import cost and library
storage grow with the size of the opened books. Releasing individual cache files need not change
the size of the database. Size projections should use a representative mix of books and distinguish
catalog entry count from imported document count.

1. Measure representative libraries at 100, 500 and 1,000 documents. The current default cap is
   500, so use an isolated configured fixture for the larger run. Mix small books, long books and
   several Bible-sized works with realistic annotations, ordinary uploads and exports. Measure file
   lengths, filesystem allocation, WAL, live database payload, reusable pages and cache separately.
2. Compare peak temporary disk use, database growth, startup and list latency, search latency,
   backup/restore time, first read after hydration, and playback memory. Page catalog and library
   queries and avoid rereading EPUB contents during storage scans. Evaluate bounded concurrent
   imports, cached per-document measurement and one hydration per document at a time.
3. Verify exact source hashes and export bytes before and after an edition update, restore, restart,
   and interrupted operation. Exercise corrupt inputs, disk exhaustion, user cancellation and an
   unavailable source. Assert unchanged document IDs, reading resumes, bookmarks, edits, tags,
   collection membership, favorites and other saved choices across reconstruction.
4. Validate an active reader, a paired device and background exports against concurrent operations.
   Confirm that library browsing and legacy records survive all failures. Test database maintenance
   and rollback on separate Windows fixtures. Compare actual before and after file sizes before
   describing any space as physically recovered.

The first decision is whether duplicate EPUB storage warrants changing the current verified-source
path. Dehydration and database optimization are independent follow-ups with separate acceptance
requirements. Each can be deferred if the measured savings fail to justify its complexity.
