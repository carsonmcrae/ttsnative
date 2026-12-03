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

The chapter and manuscript preview actions pass the saved revision and `authoring_preview=true`
to the existing reading-copy route. The revision check prevents a preview from being silently
sourced from another save. A chapter preview builds only the selected chapter. Playback uses the
shared app player and speech cache. A change to the manuscript leaves the existing preview playing
and marks it older than the draft.

Repeated listens reuse an existing authoring preview when manuscript, scope, saved revision,
timestamp and source digest match and the snapshot remains pristine. Creating and recording a new
preview are atomic. Concurrent requests in the server share a per-scope lock. Playback progress
can update without invalidating a preview. Opening the copy in the Reader or personalizing it
takes it out of reuse. A fresh preview leaves the previous copy and all its edits intact. The
advisory provenance record is one small, versioned SQLite preference per manuscript and preview
scope. Older builds ignore it and can still read the documents. The record does not change the
external manuscript ZIP format.

**Open reading copy** creates a separate revision-labeled Library snapshot for audiobook work. Its
cast, pronunciation, voice settings and timing are editable independently. An audio export uses
the chosen Library copy through the ordinary audiobook export flow. The current app keeps distinct
previewed revisions as Library documents so their playback and any later edits remain available.
A future preview cache can retire an unclaimed snapshot only after tracking active playback across
tabs and making deliberate retention an explicit action.

### Manuscript-linked narration

Keep the manuscript Markdown as the authored source for publishing. Store creative narration
choices alongside it under the manuscript ID and a committed narration revision. Document-level
settings can store cast defaults, pronunciation dictionaries and narration presets. Cast members
need their own IDs so renaming a character preserves voice assignment. Chapter-level preparation
and background tracks can use existing chapter IDs. Dialogue and emphasis need paragraph or
annotation IDs and ranges tied to the source revision. Sound cues need explicit anchors and either
a relative position within the passage or a timeline offset that can be recalculated.

A later manuscript model can assign stable paragraph IDs to unchanged blocks on save. Preserve the
original annotation ID and a source fingerprint with any range, define its offset unit, and use
surrounding context to identify repeated text. Moves with a unique match can carry the annotation
forward. Changed, ambiguous or deleted passages should remain reviewable with their original source
and a proposed placement when one can be identified. Rendering can skip unresolved assignments and
show the affected chapters to the author for confirmation. Chapter IDs remain stable through
chapter reordering. Conversion to a Library reading copy should resolve source anchors into its
section and segment IDs because heading generation and segmentation change offsets.

Bind preview and export manifests to both the committed source and narration revisions. Compare
resolved segment inputs, including spoken text, cast, pronunciation, pace, effects and engine
revision, against the current plan. Existing synthesis keys can reuse clips when those inputs
stay equal. Generate only changed clips and reassemble chapters affected by clip, timing, cue or
order changes. Distinguish a Library copy tied to an earlier revision from the authoring draft and
keep that copy available until the author chooses to replace it.

Any persisted narration choices that belong to the manuscript need a reviewed primary schema,
local revision representation and compatible, verifiable external backup payload. An annotation-only
commit must advance the marker recognized by manuscript protection. Recovery as a separate copy
must remap the manuscript ID and retain valid chapter and annotation relationships. Audio cache
files are derived. Voice profiles, samples, imported music and sound files can continue to rely on
Complete portable library protection until a compatible asset-backed manuscript format exists.
Selection and paragraph listening can use this mapping later. Experimental word-emphasis generation
remains outside the stable player and this schema contract.

## External backup protocol

A host worker collects committed revisions after a short quiet period and rechecks them
periodically. The committed database revision remains the durable indication of pending work.
The save transaction also records up to eight pending earlier revisions per manuscript for
high-impact edits, keeping the first point and the latest seven during an extended outage.
The internal revision history retains those points until the worker verifies external copies.
Normal shutdown wakes the worker for a final pass and allows up to five seconds for it to
finish. If the destination is slow or unavailable, the next launch reconciles the committed
library and pending recovery points. A crash or loss of the primary data before publication
can still leave newer work absent from external storage.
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
successful publication and leaves manual milestones available. The worker ranks verified snapshots
by revision before considering their publication dates for daily and weekly buckets. Unrecognized
or damaged archives stay in the folder and do not take up verified retention slots. A later install can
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
