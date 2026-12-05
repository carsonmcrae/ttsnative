# Decision register: 2.2.0 consolidation

Every open question from the consolidated session report, resolved. **Implement** means it is part of
the consolidation branch; **Done** means verified on `main` or the branch; **Defer** keeps the work and
its research for a later release; **Owner** needs the maintainer because it involves credentials,
publishing, money, legal questions or deleting personal data; **Abandon** means the evidence doesn't
justify it.

## Release 2.1.0

| #   | Decision                                                                       | Resolution | Why, and the next step                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Create the `release` environment, a required reviewer and both signing secrets | Owner      | GitHub shows none (checked 2026-10-22); the release workflow fails closed without them. Create them, keeping "Prevent self-review" off.                                                                                   |
| 2   | Where and when to tag 2.1.0                                                    | Owner      | At `e71d192`, never at `main` (it holds 2.2.0 work), after the Windows 11 acceptance pass on that build. The tag's own `release.yml` is the 2.1.0 version, so the new readiness gate starts with 2.2.0.                   |
| 3   | Back up the updater key and password                                           | Owner      | `~/.ttsnative-release/`; a password manager plus an offline copy. GitHub secrets are write-only, so a lost key means users can't be updated.                                                                              |
| 4   | Listen to the music before tagging                                             | Owner      | Nobody can verify crossfades, pause timing or balance by ear but you; it is on the acceptance checklist.                                                                                                                  |
| 5   | Authenticode signing                                                           | Defer      | It costs money and needs identity verification (Owner). Until then the site, the guide and the release notes say plainly that Windows SmartScreen warns, and that updates are separately verified by their own signature. |
| 6   | Plain-language descriptions for the v1.0.0 and v2.0.0 releases                 | Defer      | Editing published releases is publishing; do it after 2.1.0 with the commands in the release guide.                                                                                                                       |
| 7   | Keep #45's reading rules in 2.1.0; accept that a bare "$1" reads as money      | Done       | The rules are conservative and covered by 219 cases; the limit is documented in the Voices wiki page.                                                                                                                     |

## In this consolidation (2.2.0)

| #   | Decision                                                                                             | Resolution | Why, and the next step                                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8   | Build the update test's two versions at the same time                                                | Implement  | Picked up as `e390939`; kept only if two runs show it reliable and every check the single job ran still runs on release-equivalent builds.                                                                |
| 9   | Preset sound effects and Immersive                                                                   | Implement  | The store side exists; the rest is being finished, reviewed by the sound-effects owner.                                                                                                                   |
| 10  | A deleted preset effect                                                                              | Done       | Owner's rule: re-applying a preset restores its effects; deleting one by hand is not undone by itself.                                                                                                    |
| 11  | Immersive picks the recommended music track on the device                                            | Implement  | As #61 does today: it chooses the track and level, never turns music on.                                                                                                                                  |
| 12  | Reader screenshots show Immersive                                                                    | Implement  | With the preset work.                                                                                                                                                                                     |
| 13  | Player bar overlap (768 to 1024 px), touch targets at 320 px, label wrap at 375 px, "last N minutes" | Implement  | Small, user-visible on tablets and phones; a phone-width browser test guards touch targets afterwards.                                                                                                    |
| 14  | A shorter voice credit on voice cards                                                                | Implement  | One line per card, the full wording in one place every surface reaches, nothing a licence requires dropped.                                                                                               |
| 15  | The flaky Windows export tests                                                                       | Implement  | Root cause, not a longer time limit.                                                                                                                                                                      |
| 16  | Per-phone limits for costly actions; macOS and Linux key wording                                     | Implement  | A keyring on macOS and Linux would add a dependency: Defer.                                                                                                                                               |
| 17  | Faster installer compression or a lighter build for pull requests                                    | Abandon    | CI would no longer test what ships.                                                                                                                                                                       |
| 18  | Sound effects that sound artificial                                                                  | Implement  | Nobody has listened, so the sounds the sound-effects owner rates not credible leave automatic suggestions but stay available by hand, marked experimental; listening can promote them back. No downloads. |
| 19  | More and longer background music                                                                     | Implement  | Approved by the owner: only CC0 or public-domain tracks from the sources the library already vetted, with licence evidence, within a size budget.                                                         |
| 20  | "Sound effect" in the text-selection menu                                                            | Done       | `64efaf1`.                                                                                                                                                                                                |
| 21  | Voice Studio's Import and Create buttons side by side                                                | Done       | `a0cf032`.                                                                                                                                                                                                |

## Future work, kept

The retained follow-ups are tracked in the [TTSNative backlog](../../backlog.md). The decisions above
record what the 2.2.0 consolidation accepted or deferred at the time.

## Personal data and local cleanup

| #   | Decision                                                            | Resolution | Why                                                                                                             |
| --- | ------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------- |
| 31  | Delete copies derived from the owner's voice                        | Owner      | Personal data; nothing deletes it until the owner approves the cleanup manifest. The originals are always kept. |
| 32  | Delete the Whisper transcripts of the owner's readings              | Owner      | After the owner reviews the seven flagged takes.                                                                |
| 33  | Keep Whisper small.en                                               | Done       | Kept until 22 is decided; nothing else uses it.                                                                 |
| 34  | Delete superseded branches, worktrees and `fix/virtualenv-21.14.10` | Owner      | After the consolidation merges, from a manifest that unlinks `node_modules` links first.                        |
