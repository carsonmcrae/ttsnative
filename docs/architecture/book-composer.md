# Book Composer and manuscript protection

Writing Desk already persists an ordered manuscript with stable chapter IDs, Markdown source, title,
author, and an optimistic revision in SQLite. A save or restore archives the previous committed
revision in the same transaction. The visual editor presents the supported Markdown subset, and
the Markdown editor keeps authored source available. A browser draft buffer covers interruptions
before an edit reaches SQLite. The existing downloads compile the committed draft for Markdown,
Word, EPUB, HTML and plain text.

Book Composer changes the workspace around the same editor and draft hook. It keeps one chapter
editor mounted while changing the surrounding layout. The composer adds manuscript search, chapter
organization, draft metrics and a focus view without changing the manuscript schema. Find and replace
operate on Markdown source. The change does not introduce a database migration or a new writing or
audio dependency. [Competitive research and roadmap](../research/book-composer-competitive-research.md)

## Narration and publishing

The chapter and manuscript preview actions pass the saved revision to the existing reading-copy
route. The revision check prevents a preview from being silently sourced from a different save.
Chapter previews build only the selected chapter. Playback uses the shared app player and speech
cache. A change to the manuscript leaves the existing preview playing and marks it older than the
draft. Narration rules, timing and voice changes belong to the Library copy. An audio export uses
that copy through the normal audiobook export flow.

Reading copies remain independently editable, revision-labeled snapshots. Voice and cast settings
do not migrate between copies automatically. Stable manuscript-linked narration annotations,
targeted paragraph previews and export refresh are follow-up work. Playback resource ownership
stays with the shared player and does not rely on experimental emphasis handling.

## External backup protocol

A host worker collects committed revisions after a short quiet period and rechecks them
periodically. The committed database revision remains the durable indication of pending work.
The worker reads one book and any needed earlier revision in a SQLite read transaction, then
releases that transaction before writing to the external drive. An unavailable drive cannot
fail the original save. A saved archive is current only after its revision and saved timestamp
match and its contents pass verification. Local version history remains available from the
original database.

The external folder contains one directory per stable manuscript ID. Each published
`*.ttsnative-manuscript.zip` uses a unique ID. The ZIP contains `Read me.md`, a numbered
`Chapters/` Markdown directory, and a `manifest.json` with format identifier
`ttsnative.manuscript/1`. The manifest preserves book and chapter IDs, author, title,
creation and save dates, chapter sequence, source revision, and a SHA-256 digest for each
chapter member. The chapter file has a generated title heading followed by the saved
Markdown exactly as authored. Recovery checks the bounded set of ZIP members, format and content
before creating a manuscript. It does not extract archive entries to caller-supplied paths.

Publication stages beside the destination and uses a rename after the archive has closed and
verified. Incomplete staging files are excluded from the list. Automatic pruning follows
successful publication and leaves manual milestones available. A later install can
restore from the folder or an individual ZIP without the original SQLite database. A conflict
with an existing manuscript ID recovers to a distinct ID and leaves the original openable.
Unknown format versions require a compatible app. [Data safety and recovery](../guides/data-safety.md#automatic-manuscript-protection)

Host-only recovery uses the existing LAN policy. The selected directory must be an absolute
host path outside application install and data roots. Backup paths reject symbolic links and
junctions. A protected local installation and user-owned destination are within the trust
boundary. Checksums detect accidental corruption and do not authenticate a file against another
process with write access to the backup folder. No library credentials, voice recordings,
generated audio or unrelated documents are copied into the manuscript archive. Use a portable
library backup for those author-owned resources and their relationships.

The source checkout and both Windows channels use the same server worker and recovery screens.
The existing Writing Desk availability rule keeps authoring and backup management on the host.
The installer and updater own their install and application-data roots. Earlier application
versions can leave the external files in place, and the Markdown is readable independently.
Lifecycle behavior and older installer compatibility still require the integrated Windows
acceptance matrix.
