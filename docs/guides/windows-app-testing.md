# Testing the Windows app

Automated checks run on every app change. The [release risk review](release-process.md#windows-trial-scope)
determines the manual checks. See [desktop and releases](../architecture/desktop-and-releases.md).

## Automated (Desktop workflow, clean `windows-2025` runner)

| Check                                                                                                                                                                                                                                                            | Where                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Shell formatting, clippy (`-D warnings`), unit tests (settings file, reminders, version comparison)                                                                                                                                                              | `desktop.yml` → shell                  |
| Installer builds from the locked runtime; the model is SHA-256 verified                                                                                                                                                                                          | `npm run desktop:build`                |
| Silent per-user install; Installed Apps shows version and publisher                                                                                                                                                                                              | `scripts/desktop/smoke-test.mjs`       |
| The app starts its server; the bundled Kokoro model is ready without a download                                                                                                                                                                                  | smoke test                             |
| Real speech (voice preview) and an MP3 export of pasted text                                                                                                                                                                                                     | smoke test                             |
| Only the app's window is visible: no console windows from the server or its helpers                                                                                                                                                                              | smoke test                             |
| A second launch reuses the running app; closing the window stops the server                                                                                                                                                                                      | smoke test                             |
| The document is still there after a restart; uninstalling removes the app and keeps the data                                                                                                                                                                     | smoke test                             |
| Close, then crash: uploaded PDF, Word and EPUB files, reading position and voice, bookmark, pronunciation rule, preferences, MP3 export and window storage all come back; nothing of the app (server, WebView2, an engine's worker) is left running after either | `scripts/desktop/persistence-test.mjs` |
| A silent install into a drive without room is refused before anything is written, and the Installed Apps entry stays as it was                                                                                                                                   | `scripts/desktop/space-test.mjs`       |
| Update path: notice with notes; a wrong signature (the old version's own, then one from a different key) and a broken download refused (old version keeps running); verified update installs, reopens and keeps the user's document                              | `scripts/desktop/update-test.mjs`      |
| Release only: the update signature matches the key in the app, then the same smoke test on the signed build                                                                                                                                                      | `release.yml`                          |
| Release only: every GPL/LGPL source archive matches its pinned size and SHA-256; the release refuses to publish without it                                                                                                                                       | `release.yml`                          |
| The source manifest covers the versions of espeakng-loader, soundfile and lxml in `uv.lock`                                                                                                                                                                      | `npm run test:scripts`                 |
| UI: update notice, install progress and failures, remind later, automatic checks, release history one version at a time (Older / Newer, marks), What's new (mocked app)                                                                                          | `apps/web/src/features/updates`        |
| Version, change-file and release-notes rules; concurrent branches never collide                                                                                                                                                                                  | `npm run test:scripts`                 |

The direct installer and Store package use the same app-local x64 Visual C++ runtime. Build from a
licensed Visual Studio or Build Tools installation and select an unmodified `Microsoft.VC*.CRT` and
matching `Microsoft.VC*.OpenMP` pair under its `VC/Redist/MSVC` directory. Builders can set
`TTSNATIVE_VC_REDIST_DIR` to choose an installed toolset, its `x64` folder, or its CRT folder with the
matching OpenMP sibling. The build checks the canonical location, Microsoft Authenticode signature,
x64 architecture, matching file version, and the SHA-256 of the final staged copies. Both distribution
channels carry `msvcp140.dll`, `msvcp140_1.dll`, `vcruntime140.dll`, `vcruntime140_1.dll`, and
`vcomp140.dll` with those hashes in `runtime-manifest.json`. Whisper checks them again in its
temporary execution folder, together with the pinned Whisper executables and libraries.
[Visual Studio 2026 redistribution terms](https://learn.microsoft.com/visualstudio/releases/2026/redistribution)
· [Visual Studio 2022 redistribution terms](https://learn.microsoft.com/visualstudio/releases/2022/redistribution)

An app-local runtime allows direct and MSIX installations to dictate offline without a system-wide
dependency. New app builds must refresh the licensed toolset, rebuild both packages, and repeat the
signature, hash, clean Windows and upgrade checks when Microsoft ships runtime security fixes. A
central Visual C++ Redistributable lets Microsoft service the libraries independently, but installs
shared system components and does not replace app-local lookup in the Store package. A Windows
source installation can use the official x64 Redistributable when a required DLL is missing.
[Microsoft runtime deployment options](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files)

## What the automated checks prove, and what still needs a person

| Area                                                        | Proved by CI on a clean `windows-2025` runner                                                                                                                                  | Still needs a person on Windows 11                                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Fresh install, first launch, bundled voice, export          | Silent install, Installed Apps entry, server up, Kokoro ready, speech, MP3 export                                                                                              | The interactive installer and SmartScreen prompt; listening to the audio                                 |
| Close ends every background process                         | Closing the window quits the app and its server; after a close and a crash no process from the app's folders is left (WebView2 included; the Chatterbox worker when installed) | Task Manager check after several open/close cycles with a cloned voice in use                            |
| Not enough disk space                                       | A silent install into a 256 MB drive is refused before anything is written                                                                                                     | The interactive installer's message, and an in-app update on a full disk reopening the installed version |
| Reopen keeps everything                                     | Documents, positions, bookmarks, pronunciations, preferences, exports, window storage                                                                                          | The same after a day of real use                                                                         |
| Uninstall keeps data / deletes it only when confirmed twice | Silent uninstall keeps the data folder                                                                                                                                         | The interactive uninstall with the delete box and its second confirmation                                |
| Update                                                      | Notice, refusal of a bad signature (the old version's own and a different key's) and a broken download, verified install, document kept                                        | The first real update (needs two published releases); the message when no update is published yet        |
| Voice cloning, Studio Voice                                 | Nothing (multi-gigabyte download)                                                                                                                                              | Install, record a studio voice, read with it                                                             |

<a id="by-hand-before-a-major-or-minor-release"></a>

## Manual checks for full trials

For focused trials use the [shorter installed procedure](windows-preservation-trial.md#focused-trial)
and the checks below that exercise the changed features.

For full trials, use a Windows 11 machine or VM **without** developer tools. Use the exact
prepared Direct installer and work through these checks in order.

1. **Fresh install:** download the installer in a browser and run it (SmartScreen warns while unsigned:
   More info → Run anyway). Install with **Create desktop shortcut** ticked. Installed Apps lists
   TTSNative with its version and publisher.
2. **First launch:** start from the Start menu and from the shortcut; the start screen gives way to the
   library within about ten seconds; no console window appears; Settings → About shows the version
   without a "development build" badge.
3. **Bundled voice:** open a PDF, an EPUB and a Word document; pick a Kokoro voice; listen past a few
   sentences; export an MP3 and play it.
4. **Voice cloning (optional):** Settings → Engines → install voice cloning (several GB); wait for Ready.
5. **Studio Voice:** record a short guided session (or import a recording), create the voice, read a
   paragraph with it, change its delivery, and (with an NVIDIA card) try Fine-tune → compare → Keep, then lower its Strength and hear the difference.
6. **Settings → About:** the version (also at the bottom of the sidebar, which leads here); Release
   history one version at a time: the list of versions with the installed one marked, Older and Newer,
   each version's date and notes; What's new; Check for updates; Open data/log folder; Third-party
   notices opens the notices file. Then turn the network off: reading still works and Check for updates
   explains that it couldn't connect after the retry limit. Match the error ID to the manifest
   entry in `logs/desktop.log`. The log should show the failure category and attempt without
   including a URL. On a disposable Direct installation with an update available, briefly
   interrupt the download. The dialog should announce another attempt and restart progress.
   Restore connectivity and confirm the signed update completes without repeated consent.
   For each read, allow up to four attempts with delays of one, three and eight seconds.
   Invalid signatures, a changed version, backup failures and installer errors must stop the
   operation. Only the user can start another installation. Store builds use Store updates.
7. **Close:** close the window; in Task Manager neither TTSNative nor ttsnative-backend remains, and no
   msedgewebview2 process belongs to TTSNative after a few seconds. Repeat three times.
8. **Reopen and persistence:** everything from steps 3–5 is still there: documents and their positions,
   bookmarks, the custom voice, preferences, exports. Also end the app from Task Manager once (a crash)
   and check again.
9. **Uninstall, keep data:** Installed Apps → Uninstall, leave the delete box unticked; the app and
   shortcuts go, `%LOCALAPPDATA%\com.ttsnative.desktop` stays. Reinstall: everything is back.
10. **Uninstall, delete data:** uninstall with **Delete the application data** ticked; confirm the
    second question; `%LOCALAPPDATA%\com.ttsnative.desktop` is gone.
11. **Update:** once a newer release exists, install the older one, open it, and accept the update
    notice: the new version opens with the data kept and What's new shown once. Until then, this step
    is covered by the automated update test with a throwaway key.

## Latest results

**2026-10-30, the 2.1.0 → 2.2.0 upgrade test on the clean Windows 11 Home VM (VirtualBox; a standard
user; no Visual C++ redistributable), 2.1.0 from ttsnative.com and the 2.2.0 candidate from `49768af`.**

- **Found and fixed:** installing voice cloning downloaded everything, then failed its verification load
  with "The voice engine reported an error (OSError)", in 2.1.0 and in the 2.2.0 candidate. The cloning
  worker runs on uv's own Python, which ships `vcruntime140.dll` but not `msvcp140.dll`, so
  `import torch` failed with `[WinError 126]` loading `c10.dll`; this maintainer's PC and GitHub's
  runners have the redistributable, so nothing automated had noticed. With the desktop runtime's
  `python` folder (which ships the whole C++ runtime) first on `PATH`, the same Python imports PyTorch,
  and the worker now starts that way.
- **Passed:** installing the candidate over 2.1.0 (its installer offers to uninstall 2.1.0 first, with
  the data kept) kept every document and its reading position, both bookmarks with their notes, the
  pronunciation, playback speed, text spacing and font, the MP3 export and a custom voice; What's new
  showed once; the new Sounds tab saved an effect, which survived ending the app in Task Manager, and
  no TTSNative process remained after that. With the fix (installer `2.2.1-dev.129` from this pull
  request, installed the same way over the candidate), installing voice cloning finished, its
  verification load took about two minutes on the VM's 4 cores, and the custom voice's preview was
  generated in about three minutes and started playing (the VM's sound wasn't listened to).
- **Testing note:** Microsoft Defender's behaviour monitor stopped the app's own `python.exe` as
  `Behavior:Win32/SuspClickFix.G2` when it was started from a PowerShell window opened through the Run
  dialog, the pattern of "ClickFix" attacks. Started by clicking (the installer's last page, the Start
  menu or the desktop shortcut) nothing was flagged. Start the app and installers by clicking when
  testing, and check results in the app or with tools that don't start Python.

**2026-10-22, clean Windows 11 Home VM (VirtualBox; no developer tools; a standard user), installer
`2.1.0-dev.345` from the Desktop run on `e71d192`.**

- **Found and fixed:** the default voice didn't load (`ImportError: DLL load failed while importing
onnxruntime_pybind11_state`). ONNX Runtime and espeak-ng need `msvcp140.dll` and `msvcp140_1.dll`
  from the Visual C++ runtime, which a clean PC lacks and the runtime didn't ship; GitHub's runners have
  it installed, so every automated check had passed. With the two DLLs added by hand the same build
  read aloud, and the runtime build now ships the C++ runtime and fails if any DLL it loads is missing.
- **Passed:** install without an administrator prompt; Start menu and desktop shortcuts; no console
  window; PDF and EPUB import; MP3 export; closing leaves no process; reopening keeps the documents,
  reading position and playback speed; uninstall keeps the data unless the delete box is ticked and the
  second question confirmed; reinstall finds the library again; with too little free space the installer
  shows the space required and available and disables Next.
- **Not yet done:** the same pass on a build with the fix, and SmartScreen on a real download.

**2026-10-21, clean `windows-2025` runner, commit `4bac5e1` (with pull request #39 merged in):** every
automated check above passed in one run: the shell checks, the installer build, all smoke-test checks,
the close-and-crash persistence test (the window reached through the app's `--remote-debugging-port`
switch; WebView2 there ignores the environment-variable and registry overrides), and the update path
(notice with notes, wrong signature refused, interrupted download refused, verified update installed and
reopened with the document kept). uv 0.13.4 built the runtime.

**2026-10-21, CI build `2.1.0-dev.110` installed over dev.98 on this maintainer's Windows 11 PC (not a
clean machine).**

- **Voice cloning in the installed app:** Settings' install (NVIDIA option) finished in under two
  minutes (uv's cache on this PC already held most packages), a 23-second recording made with the
  built-in voice was analysed (no issues), a custom voice was created from it, a preview in that voice
  answered in 18 s (first use) and an MP3 export of a short text with it finished in 5 s.
- **Close and crash (persistence test, twice):** one run passed completely; in another the window
  closed but the process and its server stayed alive and ignored a second close request (no window
  left, nothing in the logs), so the test failed its close check. It did not happen again, and CI's
  smoke test passed its close check on the same build; this PC is known to flip memory bits, so it is
  recorded here rather than explained. Worth watching for in the manual checks.
- **Release rehearsal on a throwaway copy of the branch:** `release:prepare` produced 2.1.0 from the
  change files, the checks the release workflow runs passed (version in 11 places, no change file left,
  finished notes), the release notes rendered with the installer, download-page and source-archive
  links, the source archive and web SBOM were produced, and the website built against a simulated
  published 2.1.0 advertised the installer, redirected the download page to it and listed all three
  versions. Not rehearsed: the signed installer build, the environment approval and the GitHub
  Release itself (they need the secrets and a tag).

**2026-10-21, development builds up to `2.1.0-dev.98` (pull request #37), on this maintainer's Windows 11
PC (not a clean machine).**

- **Updating in place:** installing dev.98 over dev.88 kept all three documents.
- **Close and reopen, and a crash:** the persistence test against the installed app found every
  uploaded document (PDF, Word, EPUB), reading position and voice, bookmark with its note, pronunciation
  rule, preference, MP3 export and the window's own storage intact after a normal close and after the
  process was killed.
- **What the installed app touches:** the server listens on `127.0.0.1` only (port 8770); WebView2's
  network log shows only loopback traffic (update checks come from the app itself and go only to
  GitHub Releases); no firewall rule, service, scheduled task or startup entry; files only under `%LOCALAPPDATA%\TTSNative` (app) and
  `%LOCALAPPDATA%\com.ttsnative.desktop` (data, logs, WebView2).
- **Contents:** all 3,721 files of the installed Python packages match the SHA-256 in their wheels'
  RECORD files; no secrets, keys or tokens in any of the 7,224 files; the 7 signed executables are
  Microsoft's (ONNX Runtime, Visual C++ runtime) and uv's, byte-identical to the pinned uv release; the
  rest, including `TTSNative.exe` until Authenticode signing is set up, are unsigned. See
  `docs/security/supply-chain.md`.
- **Source offer:** all 16 archives in `apps/desktop/third-party-sources.json` downloaded and matched
  their pinned size and SHA-256 (bundle 58 MB).

**2026-10-21, development build `2.1.0-dev.88` (first build).**

- **CI, clean `windows-2025` runner (Windows Server 2025, not Windows 11):** installer 371 MB, installed
  size about 600 MB. Every smoke-test check passed; the only failure was the test checking Installed Apps
  before the background uninstaller had finished (the test now waits).
- **This maintainer's Windows 11 PC (not a clean machine; installed per user, then uninstalled):**
  checksum verified; silent install from PowerShell (no app launch, Start Menu shortcut, Installed Apps
  entry with version, publisher, size and homepage); window titled "TTSNative"; server healthy in about
  2.5 s; the page reaches the app's commands (version, folders, update check; Tauri falls back from its
  `ipc.localhost` transport to `postMessage` because the server's CSP allows only `'self'`);
  WebView2 data in `%LOCALAPPDATA%\com.ttsnative.desktop\EBWebView`; silent uninstall removed the app,
  the shortcut, the Installed Apps entry and the install folder and kept the data.
- **Bundled runtime against the shell's launch (emulated):** bundled Kokoro ready without a download,
  speech in 0.8 s, clean exit 0.9 s after the app closes the server's stdin.
- **Found and fixed:** the server hung at start when the app watched its stdin (Windows stalls DLL loading
  while a thread reads a pipe; now polled); a layout comment rendered as text at the top of the UI; the
  server reported 2.0.0 while the app was a development build; update errors showed technical details.
- **Not yet done:** an interactive install on a clean Windows 11 machine without developer tools, a
  custom voice in the installed app (needs the multi-gigabyte voice-cloning download), and the
  SmartScreen experience of a published download.
