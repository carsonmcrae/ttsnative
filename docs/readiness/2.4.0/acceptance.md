# TTSNative 2.4.0 acceptance

This record identifies the PR #125 builds exercised before release preparation. The release gate
checks CI, Desktop, CodeQL, and Inference & E2E again on the exact release commit. The post-publication
checks below require the public 2.4.0 release. [PR #125](https://github.com/carsonmcrae/ttsnative/pull/125)

## Before release

- [x] **Windows direct installer and retained data.** Verify the downloaded test installer opens
      the desktop app offline and preserves data through an upgrade.
      — verified: 2026-11-30 Central, Windows 11 Download VM with its network cable disconnected. The
      checksum-verified installer for PR head `13a4f02` opened Library on
      `2.4.0-dev.21+codex-launch-readiness.d4df83a3b9`. Five synthetic documents and three export jobs
      survived, and the three completed MP3 files were byte-identical. The same CI run covered a
      clean runner install, close and crash persistence, low disk space, and updates with a test key.
      [Desktop CI](https://github.com/carsonmcrae/ttsnative/actions/runs/46522098666)
- [x] **Windows reader, navigation and author workflow.** Exercise the native shell and a short
      present-tense manuscript on an installed build.
      — verified: 2026-11-30 Central, the same offline Windows 11 VM on PR head `f8b133b`. Home worked
      with the sidebar expanded or collapsed. Help highlighted the Dialogue recognition,
      Pronunciation, and Exports controls. Global search kept input focus while arrow keys and Enter
      opened a grouped local result. Exports search filtered jobs and displayed its empty state. A
      Windows file argument opened a synthetic TXT in the running app, and word highlighting
      advanced during playback. Cast Review attributed “retorts” to Nicole and “murmurs” to Marcus.
      Assigning built-in Heart and Michael in the reader produced a new 53,639-byte MP3. The only
      changes from this build's PR head to `13a4f02` were browser test files.
      [Desktop CI](https://github.com/carsonmcrae/ttsnative/actions/runs/46519211057)
- [x] **Store package upgrade and local agent.** Verify the installed Store app and packaged
      skill on an offline Windows 11 guest.
      — verified: 2026-11-30 Central, the Store VM's existing private `2.3.0.9` package upgraded to
      `CarsonMcRae.TTSNative` `2.4.0.0` x64 from PR head `13a4f02`. The test signature used
      temporary guest-only trust. All 6,936 entries outside signing metadata matched the original
      unsigned MSIX. All 11 prior documents and three export jobs remained. The unchanged skill ZIP
      authenticated to the installed app over protocol 1, and a stdio MCP client discovered 41
      read-only tools. The skill imported a synthetic TXT and started bundled Kokoro playback.
      Sentence highlighting advanced and the reader reached 1:00 elapsed with zero remaining. A
      valid 42,200-byte MP3 was exported, and a repeat attempt preserved the existing file. This
      evidence covers an in-place sideload and on-screen playback, with no audible quality
      assessment. Microsoft certification is separate.
      [Store package build](https://github.com/carsonmcrae/ttsnative/actions/runs/46522098666/job/142213303156)
- [x] **Browser, mobile layout and PR checks.** Verify the browser journeys and the PR's
      automated checks.
      — verified: 2026-11-30 Central, the PR record documents offline Help, first launch and local search with desktop
      Chromium and mobile browser emulation. GitHub CI, Desktop, and CodeQL passed on PR head
      `13a4f02`. The browser suite passed 109 tests with one pre-existing WebKit music skip. Mobile results cover emulation. A two-hour Kokoro and music run on the production-identical f8b133b build advanced to sentence 1,053 of 2,520 with zero page errors.
      [Browser and source evidence](pr-125-completion.md) ·
      [CI](https://github.com/carsonmcrae/ttsnative/actions/runs/46522099061) ·
      [CodeQL](https://github.com/carsonmcrae/ttsnative/actions/runs/46522098697)

## After publishing

- [x] (required) **The real signed update.** The published 2.3.0 direct-download app offers 2.4.0,
      verifies its signature, installs after consent, and reopens with the user's data intact.
      — verified: 2026-12-01 on disposable Windows 11 build 26300. The published 2.3.0 app
      created and read a synthetic document offline. After reconnecting, Settings offered 2.4.0
      and the operator chose Install and restart. Setup completed and the app reopened when
      the installer closed. The installed version was 2.4.0. The local server returned the same
      document ID, title and first sentence. [Before update](signed-update-before.png),
      [public offer](signed-update-offer.png), [after restart](signed-update-after.png).
- [x] (required) **The public direct download.** The live website serves the 2.4.0 installer.
      Verify its SHA-256 against the release manifest and install those bytes on a clean Windows
      environment.
      — verified: 2026-12-01, disposable clean Windows 11 build 26300. The live download link served
      423,440,676 bytes. SHA-256 matched the published release manifest and the bytes inside the
      guest: d44ce7d7628ec1783a4c411645bf4f702aa719cefcb894114bd9ba5b343300e4. The registry reported
      2.4.0 after installation, the first-run Library opened, and the local health and document
      requests succeeded. [Clean install result](public-install-check.png).
- [x] **Website and release notes.** Verified on 2026-12-01. The [home page](https://ttsnative.com/),
      [download page](https://ttsnative.com/download) and [release history](https://ttsnative.com/releases.html)
      returned HTTP 200 and linked to the published 2.4.0 installer. Its release digest and size
      matched the downloaded installer used in the clean trial.

## Blockers

The recorded PR acceptance has no unresolved blocker. The release gate verifies the exact release
commit before tagging.
