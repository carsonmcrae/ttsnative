# Sustained manuscript editing and protection

This follow-up ran on Windows 11 with Python 3.12 in the manuscript hardening worktree. It used three synthetic manuscripts, an isolated SQLite profile, an independent backup directory, the normal protection worker, and the public application API through FastAPI TestClient. The fixtures combined duplicate chapter titles, Unicode names and prose, Markdown headings and emphasis, and ordinary prose changes. The earlier [Composer performance investigation](book-composer-performance.md) measured single edits and browser interactions.

## Sustained workload

The run made 42 ordinary saves to each manuscript in round-robin order. It also deleted consecutive chapters from the smallest manuscript, replaced an entire chapter in the middle-sized manuscript, ran an explicitly protected bulk replacement in the largest, and later restored its pre-replacement revision and edited it again. The background worker used its normal coalescing policy. Across eight checkpoints, the client waited for each exact revision to report external protection. It sampled archive status every 150 ms. A concurrent client loop fetched audio from the largest manuscript's existing saved-chapter preview with the deterministic FakeEngine.

| Actual words | Ordinary saves | Median save, ms | 95th percentile save, ms | Slowest save, ms | Revisions visible in history |
| -----------: | -------------: | --------------: | -----------------------: | ---------------: | ---------------------------: |
|       50,120 |             42 |             151 |                      305 |              617 |                           40 |
|      100,225 |             42 |             230 |                      416 |            1,401 |                           40 |
|      250,540 |             42 |             483 |                      684 |            1,720 |                           40 |

The five high-impact operations took 74 ms and 98 ms to delete consecutive chapters, 152 ms for the chapter replacement, 373 ms for the bulk replacement, and 221 ms for restoring the older revision. All three manuscripts reported current external protection at the end. Across 24 observations, time from save response to current external protection was 1.29 s median, 2.78 s at the 95th percentile, and 3.20 s at its slowest. These intervals include the remainder of the wait from that save to the worker's next pass, archive IO, and the status poll.

The edit-and-listen phase lasted 56.4 wall seconds and used 45.0 CPU seconds across the Python process. Its working set was 128.2 MiB at the start, 173.9 MiB at the sampled peak, and 153.9 MiB at the last sample. This includes API client overhead, test instrumentation, SQLite, backup compression and validation, and audio preparation. Peak working set is a sampled process value. An end-of-run process sample does not measure leaked memory.

## Preview and recovery

The first selected-chapter preview took 140 ms. Eight consecutive requests for the identical scope and revision took 37 ms median, and each returned the same document ID. The disposable library held one retained source record. All 94 audio requests returned WAV data, and 32 requests overlapped an archive write interval. The 24 distinct requested clips produced 24 generated cache records and 24 corresponding FakeEngine calls. Audio requests had a median of 364 ms under concurrent load. This exercises shared API and cache behavior with a deterministic engine. It does not measure browser playback continuity, real voice inference, or listening quality.

The benchmark verified every expected pre-destructive revision by opening its archive through the preview API and comparing it with the saved manuscript. The final snapshots for all three books restored in a separate empty profile, preserving identity and exact text, chapter IDs and order, metadata, and revision. Earlier archives recovered as five independent copies with intact text and chapter IDs. The benchmark verified the recovered books reopened from that profile. Latest-copy restore and reopen took 139, 218, and 404 ms respectively. Earlier-copy restore and reopen took 120–402 ms. The independent profile started without the original database. The check retained the original synthetic profile until both phases completed.

## Storage and limits

The 24 compatible external archives remaining at the end occupied 6.25 MiB. The three latest ZIPs together occupied 0.78 MiB. The SQLite profile's database files used approximately 12.9 MiB. In that short single-day run, the archive counts reached the recent-retention window. Extended calendar buckets, clock changes, and corrupted or incomplete archives require scenario tests with controlled timestamps and faults. [Focused protection scenarios](../../apps/server/tests/test_manuscript_protection_hardening.py)

For planning, the previous 250,540-word fixture produced a 525 KiB snapshot. Ten equally large manuscripts with 30 retained automatic points each would use approximately 154 MiB at that per-file size before overlap between retention buckets. Ten additional manual milestones per manuscript would add roughly 51 MiB. Compression and archive size depend on the content. Media, personalized Library reading copies, and voices are covered by the Complete library backup and are outside this estimate.

This is one synthetic workload with an aggressive save cadence. Production workloads may differ in prose entropy, archive size, disk speed, antivirus activity, and recovery path performance. Treat the timings as a baseline for repeating the workload on the same machine and tracking changes. This run does not measure native folder syncing, an interrupted installer, hardware disconnects, or real-model playback.
