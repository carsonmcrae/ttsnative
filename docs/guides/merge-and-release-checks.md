# Merge checks and release time

GitHub requires **Validate** and dependency **review** before a merge. A normal feature PR
does not need installed release trials. Keep automated checks running while reviewing the PR.
If a check fails, inspect its failing step before retrying. For an infrastructure failure on
the same commit, retry only failed jobs. For signed candidate preparation follow the
same-attempt rule in [step 6 of the release guide](release-process.md).

Every PR runs web and server coverage, script tests, lint, types, builds, API checks, security
audits and release impact. The [server platform check](../../scripts/ci/server-platforms.mjs)
examines the complete merge diff. A PR limited to web or phone UI sources, site content and
site tools, browser tests, docs or change notes runs the full server suite on Linux x64.
Server, lockfile, build, CI and unknown changes also run on Linux ARM, macOS and Windows.
Missing history or an unclear diff uses all four. Every push to `main` and manual CI run
uses all four platforms. This selection never changes release acceptance.

For a release, save time in this order.

1. Test the combined features and browser playback before preparing the installer. A fix
   after preparation requires a new candidate and fresh installed evidence.
2. Choose the [Windows scope](release-process.md#windows-trial-scope) early. Prepare clean snapshots and
   verified source packages during the build. Start independent guests together if the
   machine has enough memory and disk throughput. Never share a writable profile across
   guests. Start each independent restore after its own source is closed and captured.
3. As soon as the **final evidence commit** reaches `main`, dispatch **Inference & E2E**
   on that commit alongside CI, Desktop and CodeQL. Playwright divides the complete suite
   across three runners. One also runs real-model inference. All three must pass.
   A preflight on an earlier commit cannot satisfy the final check.

## Time budget

Use elapsed time per candidate, including queueing and retries. Separate the wait for GitHub
from the time spent testing installed copies. These are historical measurements made on
December 29, 2026, before the scheduling changes.

| Stage                                      | Observation                             | What to plan for                                                                                                                        |
| ------------------------------------------ | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| CI on eight recent PRs                     | Median 20 minutes, range 10–83 minutes  | On those runs Linux x64 server checks finished in roughly 6–12 minutes. The other reporting jobs finished earlier. Allow for the queue. |
| Full Windows VM trials on six candidates   | Median 56 minutes, range 44–104 minutes | Reserve one to two hours per candidate after package preparation.                                                                       |
| Latest upgrade through independent restore | Median 18 minutes, range 16–41 minutes  | This is part of the focused path. Add the feature checks, evidence review and other required acceptance work.                           |
| Four recent Inference & E2E runs           | 19–24 minutes with one runner           | Three independent runners split the browser tests. Setup runs on each runner, so the actual saving depends on runner availability.      |

The [2.9.0 publication records PR run](https://github.com/carsonmcrae/ttsnative/actions/runs/52471099802)
took five attempts. Its macOS server job finished last. For PRs limited to presentation
changes, a Mac queue no longer delays the server check. Still investigate failures in any
affected platform before merging.

VM timings use the first prepublication guest log creation through the last guest log write,
including overlap. They cover 2.6.1, 2.7.0 and both candidates of 2.8.0 and 2.9.0.
The 2.9.0 candidates took 89 and 44 minutes respectively. A
[Firefox runner change](../readiness/2.9.0/acceptance.md) required the second candidate.
Avoid repeating this work by verifying the combined release before preparing signed packages.
Recalculate after the first focused releases. The historical subset is an estimate of the
upgrade and restore steps only.
