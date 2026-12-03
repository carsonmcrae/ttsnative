# Book Composer performance and recovery evidence

The Windows benchmark ran on the Book Composer feature worktree based on `81c37715`, using
FastAPI's in-process TestClient, the app routes, SQLite, and the production filesystem writer.
The machine ran Windows 11 and Python 3.12.10 on an AMD Ryzen 9 5950X. Each trial used a new profile
and a separate external backup directory. Manuscripts were synthetic. They included duplicate
chapter names, Unicode title and author metadata, Markdown headings, bold and italic runs, hard
line breaks, and lists. The fixtures remained within the existing two-million-character cap.

The protection trials used the background worker with automatic protection enabled. There were two
trials per size and three comparison runs per size on the unchanged shared baseline `81c37715`.
The separate selected-chapter measurement used three trials per size and disabled automatic backup
to isolate reading-copy creation. App-level timing includes API validation, request processing,
and client JSON decoding. Time to archive runs from the first save response to detection of its
published archive, polling every 25 ms, and includes the worker's coalescing delay.

## Measured results

Wall time in milliseconds, rounded to the nearest millisecond. Baseline medians for existing routes
appear in parentheses.

| Actual words | Chapters |      Save | Reopen API | Save response to external archive | Clean-profile restore | Selected-chapter reading copy | Full-book reading copy |
| -----------: | -------: | --------: | ---------: | --------------------------------: | --------------------: | ----------------------------: | ---------------------: |
|       10,030 |        2 |   35 (33) |     9 (10) |                             2,020 |                    48 |                            90 |              110 (101) |
|       50,120 |        8 |   68 (57) |    11 (10) |                             1,995 |                    70 |                            91 |              353 (327) |
|      100,225 |       15 |  96 (102) |    14 (20) |                             1,988 |                   111 |                           109 |              564 (558) |
|      250,540 |       36 | 217 (197) |    33 (25) |                             1,902 |                   235 |                           100 |          2,415 (1,798) |

Selected-chapter copies used the first chapter, approximately 7,000 words. The route returned the
selected chapter and its nested heading and rejected a stale revision with HTTP 409. For 250,540
words the two full-book copies took 1.98 and 2.85 seconds. The three baseline trials ranged from
1.76 to 2.06 seconds. The sample warrants a repeat under quieter conditions before attributing the
difference to a particular code path.

Resource and archive figures below are approximate medians except for the input size. The working-set
increase measures the sampled peak minus the value when the phase began. Process CPU includes app
threads, the client, and the measurement itself. Archive growth includes the immediate predecessor
when the initial blank draft is captured, plus the two populated revisions. Compression varies
with the content of a book.

| Actual words | Input text, KiB | First populated archive, KiB | All archives after next revision, KiB | Worker interval CPU, ms | Worker interval RSS increase, MiB | Save RSS increase, MiB | Restore RSS increase, MiB |
| -----------: | --------------: | ---------------------------: | ------------------------------------: | ----------------------: | --------------------------------: | ---------------------: | ------------------------: |
|       10,030 |              57 |                           22 |                                    38 |                      78 |                               0.2 |                    0.9 |                       0.6 |
|       50,120 |             285 |                          106 |                                   198 |                      86 |                               0.1 |                    3.5 |                       2.7 |
|      100,225 |             569 |                          211 |                                   407 |                     117 |                               0.8 |                    4.8 |                       2.6 |
|      250,540 |           1,423 |                          525 |                                 1,035 |                     164 |                               1.1 |                   11.1 |                       5.2 |

## Recovery verification

Every protection trial compared the restored manuscript against the saved fields. Fresh-profile
restore preserved the manuscript ID, revision, title, author, timestamps, ordered chapter IDs and
titles, and exact Markdown strings. The script reopened the imported book through the API and
confirmed equality. It also extracted a chapter from the standard ZIP and verified the written
content was independently readable.

The next saved revision deleted a chapter, edited the prose, and changed the title. In manuscripts
with three or more chapters it also changed their order. The protection endpoint reported
`current` for the actual latest revision. Restoring the earlier archive after importing that
latest book produced a separate recovered manuscript. The earlier chapter list and all text
matched the previous draft. The latest book still reopened unchanged.

These measurements cover backend save, read, backup, recovery, and reading-copy creation. Editor
opening and chapter switching, keystroke-to-autosave latency, physical playback, cleanup over a
long browser session, and installer lifecycle require separate acceptance. Repeated trials shared
a Python process, so absolute working-set figures are unsuitable for measuring retained memory.

## Chromium Composer walkthrough

The browser benchmark used headless Chromium at 1440 × 1000 against a local production-style
TTSNative server on the same Windows machine. The application loaded through its normal HTTP routes
and built web assets. A disposable profile held four synthetic books, each split into 20 chapters.
Each size ran once in a fresh browser context. The test opened the Writing Desk, entered the
Composer, switched to chapter 11, inserted one short sentence, waited for autosave, and polled the
protection endpoint every 100 milliseconds until the matching saved revision was current. Each book
had already completed its previous external backup before timing began.

|   Words | Shelf to editor, ms | Expand, ms | Switch chapter, ms | Edit to visible, ms | Edit to autosave, ms | Save to backup, ms |
| ------: | ------------------: | ---------: | -----------------: | ------------------: | -------------------: | -----------------: |
|  10,000 |                 457 |         67 |                 79 |                  31 |                3,087 |              2,071 |
|  50,000 |                 864 |         38 |                 73 |                  22 |                3,086 |              2,142 |
| 100,000 |                 839 |         52 |                101 |                  28 |                3,127 |              2,050 |
| 250,000 |                 878 |         64 |                 91 |                  51 |                3,245 |              2,100 |

Autosave timing includes the existing three-second idle delay. Save-to-backup timing includes the
two-second worker coalescing delay and polling resolution. Browser timings include Playwright's
interaction and observation overhead.

|   Words | Renderer task time through autosave, ms | JavaScript heap after save, MiB | Additional external backup, KiB |
| ------: | --------------------------------------: | ------------------------------: | ------------------------------: |
|  10,000 |                                     358 |                            11.3 |                            10.6 |
|  50,000 |                                     273 |                            13.8 |                            16.3 |
| 100,000 |                                     318 |                            23.9 |                            22.4 |
| 250,000 |                                     413 |                            25.9 |                            40.3 |

Renderer task time is the Chromium DevTools `TaskDuration` change from before opening the manuscript
through autosave. Heap is the sampled used JavaScript heap after autosave. These observations
provide neither a renderer CPU utilization rate nor total or peak browser RAM. The repeated
synthetic prose compresses readily, so the storage deltas are specific to these fixtures. Model
inference, sustained narration while editing, and resource cleanup after a long session were
outside this browser measurement.

## Replaying an unchanged chapter

The hardening benchmark made twenty requests to prepare the same saved revision of a synthetic
2,200-word chapter in each of two fresh Windows test libraries. Each request also fetched the
same playable segment through the shared synthesis path. Both used the same Markdown import,
SQLite storage and deterministic test engine. The baseline used the ordinary reading-copy path,
which was the original Composer preview behavior. The second used authoring-preview reuse. Database
growth measures the main SQLite file after checkpointing. RSS is sampled after each play request.

| Measure                                               | New reading copy each time | Authoring-preview reuse |
| ----------------------------------------------------- | -------------------------: | ----------------------: |
| Library documents created                             |                         20 |                       1 |
| Retained source bytes                                 |                    237,120 |                  11,856 |
| SQLite file growth, bytes                             |                  1,720,320 |                 110,592 |
| Generated audio entries                               |                          1 |                       1 |
| Generated audio bytes                                 |                     88,684 |                  88,684 |
| Median repeat time to prepare preview, ms             |                      107.3 |                    22.8 |
| Median repeat time through the first WAV response, ms |                      253.8 |                   145.6 |
| Process CPU time across twenty requests, ms           |                      2,406 |                   1,250 |
| Highest sampled RSS above pre-run baseline, MiB       |                        3.6 |                     2.9 |

The shared speech cache already handled identical segment audio under different document IDs, so
both paths synthesized one clip. Reusing a preview removes repeated source and segment imports.
These single-run measurements include in-process client overhead and exercise one segment, no
physical playback or model inference. Distinct previewed revisions may still create additional
snapshots so older playback, export and Reader work remain available.
