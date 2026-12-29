# Apple Silicon desktop preview

This is a local developer build of TTSNative for an Apple Silicon Mac. The published desktop
download remains Windows only. The preview uses a separate app identifier and ad hoc signing.
It is for testing on the Mac that built it. Do not distribute the app or use it with your only
copy of a manuscript or voice.

## Build and open

Use macOS 14 or later on Apple Silicon, Xcode with its command line tools, native ARM64 Node
from `.nvmrc`, npm and rustup. Build from a clean checkout without release credentials or
test hooks. The first build needs internet access for pinned tools, packages and voice files.

```sh
npm ci
(cd apps/desktop/src-tauri && rustup toolchain install)
npm run desktop:mac
open apps/desktop/src-tauri/target/release/bundle/macos/TTSNative.app
```

The shell starts the bundled server on loopback and loads the same compiled web app as Windows.
The preview bundles Python, locked server packages and the verified Kokoro model. Reading with
Kokoro needs no hosted service. Optional downloads still require internet access. Phone pairing
and LAN authentication follow the existing server policy. Do not open access to an untrusted
network.

The data, logs and preferences live under
`~/Library/Application Support/com.ttsnative.desktop.macpreview/`. Rebuilding replaces only
the app. Before replacing the preview, save your work, export a Complete library backup and
verify your external manuscript copies. See [data safety](data-safety.md). This preview adds
no new manuscript or backup format. Cross-platform restoration of absolute paths and external
folder permissions still needs verification. Keep the original library intact.

## Choose an external manuscript backup folder

In **Settings → Backup & recovery → Manuscript protection**, select **Choose folder**. The Mac
shows a system folder dialog. Pick a location outside the app bundle and the preview data folder.
Check the path, then select **Save backup folder**. Cancel leaves the location unchanged. The host
browser uses the same control. A paired phone cannot choose a folder or see the host path.
Neither tier of the on-device iPhone or Android app manages desktop manuscript backups.

If an earlier preview stored copies inside the app bundle, copy those archives to an external
folder before replacing the app. The preview now rejects the entire bundle as a backup destination.
Changing the location leaves existing archives where they are.

This developer build uses the Mac’s built-in `/usr/bin/osascript` utility for the prompt. If the
utility is unavailable, the dialog times out after two minutes, or macOS denies permission, enter
the full path directly and confirm that TTSNative can write there. A selection saves no permanent
sandbox permission. A future App Store build needs a sandbox-compatible picker and persistent
access through security-scoped bookmarks.

Test with a disposable manuscript. Cancel once, select a new folder, save it and run **Back up
manuscripts now**. Reopen TTSNative, confirm the destination is still selected and recover a copy
from **Show folder backups**. Keep the original manuscript and archives intact.

## What to check

The 2.10.0 development preview shares [proofreading](../wiki/Proofreading.md)
and [library selection](../wiki/Reading-Documents.md#your-library) with the computer browser.
On the Mac, correct the second of two identical sentences, choose **Save and replay**,
then export current reading text and reopen it in TextEdit. Verify the original and undo
after relaunch. Filter the library and confirm that **Select all** acts on matches only.

- Start offline after building. Read a short passage in Simple TTS, import a local book from
  Library or Finder’s Open With menu, try playback and regenerate a sentence. Export MP3
  and check it in another player.
- In Writing Desk, edit and save a disposable manuscript, quit, reopen it and verify revisions.
  Check both window close and Command-Q with unsaved work. Confirm a backup restores elsewhere.
- Exercise microphone consent, voice creation, optional engines, cancellation, errors and retry
  on a test Mac. Never share real recordings or data directories in CI or bug reports.
- Under About, check the Mac preview notice and open the log folder. Include the error ID and
  Mac model when reporting failures. Remove personal text and paths from any shared log excerpt.

Each pull request and push to `main` runs the Mac preview workflow. For an unsubmitted branch
use **Actions → Mac desktop preview → Run workflow**. It builds the shared app,
launches the native executable on a clean hosted runner, checks that the mounted web reader can
call the native bridge, checks local speech and exports a synthetic document. It compares every
served web asset and route against the current build, saves a correction, then restarts and
checks the edited text export and preserved original separately. The smoke test refuses an existing preview library. It checks the
local server behind the window. It cannot certify audible quality, native window interaction,
accessibility or App Store compliance.

## Work before a Mac App Store submission

The preview uses native macOS window controls. The Windows updater, Windows data eraser,
Explorer file registration, automatic rollback and CUDA are unavailable here. Use in-app
import and a local rebuild during development. The preview can save a chosen backup path. Verify
that a sandboxed build can reopen that folder after restart before relying on automatic backups.
Finder file associations, optional model support, permissions and microphone handling need Mac testing.

1. Replace on-demand executable installation with bundled, reviewed helpers for the Store.
   Audit CPython, model workers and every native library. Review redistribution and source
   obligations, including eSpeak NG and its data, for the intended channel.
2. Enable App Sandbox. Give helpers only the inherited permissions they require. Verify
   local networking, microphone consent, user-selected files and durable backup folder access
   through security-scoped bookmarks. Retest app termination and recovery with real data copies.
3. Reserve the production identifier in the owner's Apple team. Use the correct App Store
   provisioning profile and sign nested binaries, the app and installer in order. Keep signing
   credentials in a protected release environment separate from pull requests.
4. Complete privacy disclosures and screenshots, verify backup recovery and upgrades on clean
   and existing installations, then validate a signed candidate in TestFlight. App Store
   submission requires a separate approval.

Review Apple's [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
and Tauri's [App Store distribution guide](https://v2.tauri.app/distribute/app-store/) before
preparing a candidate.
