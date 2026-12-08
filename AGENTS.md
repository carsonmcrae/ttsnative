# Working on TTSNative

Instructions for anyone changing this repository, people and coding agents alike. They add to
[CONTRIBUTING.md](CONTRIBUTING.md); where an agent's tool has its own instruction file, it points here.

## One product, five surfaces

TTSNative ships as the Windows app, the same app in a browser on that computer, the same app on a
phone over the home network, the website ttsnative.com, and the documentation. The Windows app and the
browser serve the same built web assets from the same server, so a feature built for one reaches the
others unless it is deliberately limited.

Every user-facing change is assessed against all five before it is called done (CONTRIBUTING.md,
"Cross-surface consistency"), and its change file declares the result (`.changes/README.md`,
"Surfaces"). CI rejects a change file that leaves a surface undeclared, changes one app surface but not
the others without a stated limitation, or declares the website or the docs differently from what the
pull request changes. The website only describes what the newest **published** release has; content
for an unreleased version is gated with `<!-- if:released-X.Y.Z -->`. A significant feature also
gets a review of the relevant public guide, stable internal links, and release-gated website copy.
Follow the [website discoverability guide](docs/guides/site-discoverability.md) for indexing checks.

A phone limitation is enforced by the server (`apps/server/src/ltts/lan/policy.py`) and explained in
the interface. Never weaken LAN authentication to make a phone behave like the computer.

## How changes land

- Work in your own git worktree; never switch branches or stash in a checkout someone else uses.
  Install real dependencies there (`npm ci`, `npm run setup`). Never link `node_modules` between
  worktrees: deleting a worktree through such a link deletes the real folder.
- One pull request per change, from `main`. Pull requests merge in number order: wait until the one
  ahead of yours merges, then rebase onto `main` (never merge `main` in) and push with
  `--force-with-lease`.
- Commits are authored by the maintainer's identity. No co-author trailers, "Generated with" lines or
  bot commits; dependency updates are re-applied in an owner-authored commit and the bot pull request
  is closed, citing it.
- Only the maintainer merges, tags, publishes releases, deploys the website or changes repository
  settings and credentials.
- Offer the newest eligible Windows installers on the website, with at least three when available.
  Preserve the original release assets under the existing eligibility and security policies.
  Follow the [Windows installer retention rules](docs/guides/release-process.md#windows-installer-retention)
  and document what an earlier version can reopen when library formats or features change.
- Every pull request adds a change file (`npm run change -- <bump>`). Never edit version numbers or
  `CHANGELOG.md` by hand; `npm run release:prepare` and `npm run release:amend` write them.

## Persisted data and recovery

2.6.0 is the persisted-data protection and managed recovery compatibility baseline. Preserve verified
forward upgrades from supported versions, including supported legacy sources. Prefer additive schema
and format changes that retain unfamiliar fields when older versions save. Name the newer data and
features an older release cannot use or preserve. If safe backward compatibility is impractical,
keep the newer library intact, warn the user before switching, and provide a verified recovery path.
Never force a destructive reverse migration or silently discard newer data.

Update the [Windows compatibility record](docs/guides/windows-version-compatibility.md) and the
[release recovery requirements](docs/guides/release-process.md#persisted-data-and-recovery-compatibility).
Qualify managed recovery for eligible versions starting at 2.6.0. Grow the window to the current
release and its two most recent eligible predecessors as those releases become available. Earlier
versions receive best-effort recovery with documented limits and do not gate the coordinator.
Add focused tests and record installed evidence for each claimed path. Verify security eligibility
for the version and channel separately from authenticity and library compatibility. Preserve the
newer library and external manuscript backups throughout any supported transition. Follow the
[managed recovery roadmap](docs/architecture/desktop-and-releases.md#managed-recovery-roadmap).

## Gates

`npm run check` must pass: formatting, lint, types, API types, dependency rules, zero duplicated
blocks (jscpd), 100 % line and branch coverage for the web app and the server, the script tests and
the build. Also run `npm run test:e2e` for interface or playback changes and `npm run test:inference`
for engine changes. Don't exclude files, lower thresholds, delete behaviour or add hollow tests to make
a gate pass; report a gap you can't close honestly. A new language, runtime or package manager fails
`npm run lint:repo` until its security tooling comes with it (CONTRIBUTING.md, "Adding a language or
package manager"). Release readiness has its own gate
([docs/guides/release-process.md](docs/guides/release-process.md)).

### Token and Usage Efficiency

- Prefer targeted file inspection over exhaustive repository scans.
- Reuse existing investigation results where applicable.
- Limit command output to relevant information.
- Avoid repeatedly reading unchanged files.
- Run targeted tests during implementation and full required validation at closeout.
- Avoid unnecessary subagents and redundant review passes.
- Keep progress updates concise.
- Maintain a concise, persistent handoff document containing current progress, decisions, blockers,
  and remaining work.
- Do not reduce test coverage, security standards, or acceptance criteria to conserve tokens.

## Data and secrets

- Never commit or print credentials: SonarQube tokens, the updater signing key and its password,
  GitHub tokens. Pass them through environment variables at run time, never through files in the
  repository.
- Recordings, voices made from them, adapters and their transcripts belong to the people who recorded
  them. Don't upload, commit or delete them without the owner's explicit say-so.
- Never claim something was heard, tested on a device or verified when it wasn't; say what was
  automated, simulated or blocked.

## Manuscript protection

- Every feature that persists author-created manuscript data must review the external backup format
  and recovery path. Keep the backup compatible, or introduce a format version and test recovery of
  the older versions still supported. Include ordering, authored formatting and metadata in the
  recovery comparison.
- Plan author-created data across primary persistence, internal revision history, external
  manuscript snapshots, and Complete portable library backups. Verify recovery with a clean
  installation. Document older-version behavior, unsupported formats and migration expectations
  before changing the backup contract. This applies to scenes, outlines, character and research
  notes, and manuscript-linked narration.
- Automatic protection uses committed manuscript revisions. A backup failure must leave local
  saving available. Publish only complete, verified archives outside the install and data folders.
  Keep a recoverable last copy and require explicit confirmation for any user-requested deletion.
- Retain external manuscript copies during application updates, repair, rollback, reset, uninstall
  and application data erasure. Manage host paths only on the computer running TTSNative. See the
  [data safety guide](docs/guides/data-safety.md#automatic-manuscript-protection).
