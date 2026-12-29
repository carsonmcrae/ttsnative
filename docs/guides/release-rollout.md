# Branch closeout and release rollout

Use this checklist to take an integrated TTSNative branch from final validation through Direct
Windows, the website, and Microsoft Store delivery. The
[release process](release-process.md) defines the gates and recovery rules. The
[Windows preservation trial](windows-preservation-trial.md) defines the installed tests.

## 1. Close out the integration branch

1. Record the checkout, branch, local and remote SHAs, and intended comparison release. Reconcile
   the full change inventory against the branch diff, pending change files, and workstream handoffs.
   Confirm where each change reaches Windows, the host browser, paired phones, the website, and the
   documentation. Preserve intentional exclusions and user data.
2. Refresh the main and integration refs and the pinned development tools. Run the full source,
   coverage, browser, inference, Windows Desktop, and relevant website and security checks. Run the
   separate pinned Appearance comparisons for appearance changes. Resolve failures without
   relaxing assertions, coverage gates, or snapshot tolerances. Review expected, actual, and diff
   images with the maintainer before changing any baseline. Record the exact SHA for every pass.
3. Push the approved integration branch to origin. Use a fast-forward when possible. If the
   branch needs a rebase, follow the repository's rebase and lease policy. Open or update the
   product PR against `main`. Include the feature inventory, verification results, and remaining
   release-only steps. Keep the pending change files in the branch.
4. The maintainer reviews and merges the product PR. Fetch `origin/main` and record the resulting
   merge SHA. Verify required checks on the appropriate base and head, and confirm the intended
   changes in main. A canceled run does not count as a successful check.

For an authorized normal push and new product PR, substitute the integration branch and the
path to its reviewed PR body. If a PR already exists, update that PR.

```sh
git push -u origin <integration-branch>
gh pr create --base main --head <integration-branch> --body-file <reviewed-pr-body.md>
```

After the product PR merges, the release version, protected candidate, public installer, and Store
submission each have a separate approval and evidence trail.

## 2. Prepare the release on main

1. Confirm the latest version actually published as a normal GitHub release. Use
   `npm run release:status` on updated main to compare the pending notes and proposed version.
2. From updated main, create a release branch and use `npm run release:prepare`. Review the
   generated version files, changelog, and `docs/releases/X.Y.Z.md`. Rewrite the draft summary
   and remove the draft marker. Publish the changes for review in a separate release PR. The
   maintainer merges it. Keep version and changelog edits under the release scripts.
3. If work lands between release preparation and the final version tag, follow the
   [release amendment procedure](release-process.md#a-pull-request-lands-after-the-release-branch-was-cut).
   Merge the amendment PR before creating a new candidate. A change to certified build inputs
   requires a new candidate and fresh evidence while the final version is still untagged.
4. If the installed catalog depends on a protected content tag, verify the exact asset bytes
   and commit before the maintainer creates it. Verify all catalog URLs by size and SHA-256
   before accepting packaged downloads. Keep older catalog tags available.

## 3. Build and certify one protected candidate

The maintainer creates and pushes a new lightweight `vX.Y.Z-candidate.N` tag on the prepared
main commit. Use the Release workflow in preparation mode and complete the protected
`release` environment review through the existing owner workflow.

```sh
gh workflow run release.yml --ref vX.Y.Z-candidate.N -f prepare_only=true
```

- Record the tag, commit, successful Actions run ID and attempt. Retrieve
  `candidate-direct-<attempt>`, `candidate-store-<attempt>`, and the two
  `candidate-inventory-<channel>-<attempt>` receipts from that same run and attempt. Verify
  package names, sizes, SHA-256 digests, updater signature, Store identity, and provenance. If
  the build partially fails, rerun all jobs or prepare a new candidate so the evidence stays
  together. Keep the exact candidate assets available until promotion.
- Use a disposable Windows account or VM and synthetic data. Record the result of
  `npm run release:status` and the [scope review](release-process.md#windows-trial-scope).
  Always upgrade the latest Direct installer, reopen, exercise the changes and independently
  restore a Complete backup. For full trials add 2.1.0, 2.2.0 and the forced failures.
  Run applicable packaged Store trials separately.
  Verify earlier-version behavior using the documented supported recovery paths.
- Confirm that candidate-specific data and runtime requirements pass. Check installed runtime
  versions, optional engine compatibility, required inventories and advisory audits, and the
  installed backup and user-data protections. See
  [dependency and release coverage](../security/dependency-coverage.md) and the
  [Windows version compatibility record](windows-version-compatibility.md).
- Record observed data-preservation results with the exact artifact identities and trial
  environment. Open the readiness-evidence PR with changes only under `docs/readiness/X.Y.Z/`
  after the candidate. The maintainer merges it. A change to code, release notes, or build
  inputs requires fresh candidate certification.
- On the intended final main commit, run `npm run release:gate -- X.Y.Z`. Confirm passing
  CI, Desktop, CodeQL, and Inference & E2E on the commit the gate requires. Run Inference & E2E
  on main when needed. The before-release acceptance items must be recorded, with the
  after-publishing items left for the actual public release.

## 4. Publish Direct and verify the public release

1. After explicit approval, the maintainer creates and pushes the annotated `vX.Y.Z` tag on
   the reviewed main commit containing the readiness evidence. The Release workflow promotes
   the certified Windows bytes, builds the source and web archives, verifies the uploaded
   assets, and publishes the GitHub release. Record the tag SHA and the successful run.
2. Follow the Pages workflow dispatched by Release. Verify the home, install, download, and
   release-note pages expose the intended published version. Confirm the public Direct installer
   matches the certified bytes, with the matching checksum, updater manifest and signature.
   Check older downloads against the [installer retention policy](release-process.md#windows-installer-retention).
3. Within the post-publication verification window, exercise the actual in-app signed update
   from the previous public Direct version. Confirm the app reopens and its fixture library
   survives. Clean-install the public Direct download in a disposable profile. Record both
   trials and the public Pages result in the after-publishing readiness record.
4. If Release failed before publication, follow the
   [same-tag draft recovery procedure](release-process.md#the-flow). If GitHub published
   successfully and Pages alone failed, rerun Pages with the expected installer version.
   If a required public smoke check fails, escalate the documented pre-release and forward
   patch path to the maintainer. Keep the original tags and historical assets intact.

## 5. Submit the separate Store release

After Direct and Pages are verified, the maintainer submits the unchanged unsigned MSIX from
`ttsnative-store-package-<attempt>` in the successful final Release run to Partner Center.
Record the exact package filename, SHA-256, production identity, and submission reference.
Use an approved limited flight when available. Monitor certification, verify the version
that Microsoft actually delivers, and complete the
[Store delivery checks](windows-preservation-trial.md#check-microsoft-store-delivery-after-github-publication).
Record GitHub Direct, Pages, and Microsoft Store status separately. A Direct release can be
live while Store certification is pending.

## Evidence to hand back

| Milestone            | Record                                                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product PR           | Branch, exact tested SHA, feature inventory, review, and consolidated check links                                                                   |
| Release PR           | Version, generated notes, release PR and merge SHA, any amendment PR                                                                                |
| Candidate            | Protected tag and source SHA, run and attempt, Direct and Store sizes and hashes, both inventory receipts and attestations, installed trial records |
| Final tag and Direct | Readiness PR, final tag and SHA, Release run, public assets and signed update verification                                                          |
| Website              | Pages run, verified URLs, current and eligible historical downloads                                                                                 |
| Store                | Exact MSIX, Partner Center submission, certification, delivered version and installed trial evidence                                                |

Only the maintainer merges, creates protected tags, approves release environments, authorizes
publication and deployment, and submits to Partner Center. Use existing workflows and keep keys,
credentials, customer data, recordings, and raw private logs out of the evidence.

## Worked example

For 2.5.0, preparation preceded several product changes. The maintainer merged
[amendment PR #135](https://github.com/carsonmcrae/ttsnative/pull/135) before certifying
[`v2.5.0-candidate.2`](https://github.com/carsonmcrae/ttsnative/actions/runs/47035987919).
[Readiness PR #136](https://github.com/carsonmcrae/ttsnative/pull/136) recorded exact Windows trials.
The [production Release run](https://github.com/carsonmcrae/ttsnative/actions/runs/47128291633)
then triggered [Pages](https://github.com/carsonmcrae/ttsnative/actions/runs/47129955272).
[PR #137](https://github.com/carsonmcrae/ttsnative/pull/137) recorded the live signed update,
clean installation, and site checks. The public verification record is in the
[2.5.0 readiness notes](../readiness/2.5.0/acceptance.md). Verify Store delivery separately with
Partner Center and an installed Store build.
