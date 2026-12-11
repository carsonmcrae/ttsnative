# Appearance verification

## Screenshot comparisons

`npm run test:visual` builds the app with a fixed display version and compares six screenshots in
Chromium. It boots a fresh production-style server with no voice models. The scenes use fixed
documents and dates, packaged fonts, and a silent WAV with a fixed narration timestamp for the
active-word screenshot.
The desktop viewport is 1440 × 960 and the mobile Reader viewport is 390 × 844. Both use device scale

1. Playwright waits for fonts and disables screenshot animations.

The `tests/visual/baselines/` PNGs cover the patterned desktop Library, dark mobile Reader with word
highlighting, Paper Writing Desk, forced-colors Settings with a selected and focused radio,
Immersive Reader with the compact toolbar, and the Custom theme with an independently chosen accent
and background design.

The comparator allows zero differing pixels beyond each scene's color threshold. Five scenes use a
threshold of zero. The Library uses 0.004 for the measured one-step RGB rounding at the selected
sidebar row's edge across hosts.

### Review and update

1. Run on Linux amd64 in the exact Playwright image named in
   `.github/workflows/appearance-visual.yml`. Use the repository's Node version (`.nvmrc`), run
   `npm ci`, and run `LTTS_SKIP_MODEL_DOWNLOAD=1 npm run setup` in a fresh checkout in the container.
   Use [`--ipc=host`](https://playwright.dev/docs/docker#recommended-docker-configuration) with Docker.
2. Run `npm run test:visual`. The command fails for missing or changed images. Download the
   `appearance-visual-failure` CI artifact or open the local report with
   `npx playwright show-report playwright-report/appearance-visual`. Inspect the expected, actual and
   diff PNGs. Confirm the affected controls and document surfaces still meet the appearance design.
3. Once the visual change is approved, run
   `npm run test:visual -- --grep '<affected test title>' --update-snapshots=all` in the same
   container. For a reviewed browser-image upgrade, use the same update command without `--grep`.
4. Review the resulting PNGs, run `npm run test:visual` again without an update flag, and include
   only the approved baselines with the change. Keep both the Playwright package version and the
   browser image pin in sync when upgrading.

## Native Windows accessibility acceptance

Use an approved Windows test machine or VM, a disposable app profile and sample documents. Record
the app commit, Windows build (`winver`), NVDA and Edge/WebView2 versions, effective viewport and
zoom, and contrast theme. Capture the actual Speech Viewer output and app screenshots from this run.

### NVDA and keyboard

1. Start NVDA and open its **Tools → Speech Viewer**. Open **Settings → Appearance**. Use Tab and
   Shift+Tab to move between groups. If necessary use `NVDA+Space` to enter focus mode to operate a
   control. Leave visual focus cues enabled. [NVDA user guide](https://download.nvaccess.org/documentation/userGuide.html)
2. Tab to **Theme** and use arrow keys to move between **Blush Pink** and **Sage Green**. Expect the
   group and radio names, a checked state on the selected option, a visible check and focus cue, and
   a single checked option. To inspect an unchecked option without arrow-key selection, switch to
   browse mode, move to that radio with the browse cursor, and inspect its state in the speech log.
3. Tab to **Background design**, use Space to expand it, then Tab to the design selector. Choose
   **Dotted grid**. Expect the disclosure state, a named combo box with its value, and separately
   named **Pattern intensity** and **Pattern spacing** selectors. Set **Solid** and confirm those two
   conditional controls leave the tab order. Restore **Dotted grid** for the next checks.
4. Tab to **Contrast** and use arrow keys between **Standard** and **High**. Expect the same name,
   checked-state, check mark, and focus distinctions as in the Theme radio group.
5. Activate **Restore appearance defaults** with Enter. Expect the modal title **Restore device
   appearance?**, keyboard focus inside it, and reachable **Cancel** and **Restore appearance**
   buttons. Dismiss it with Escape, then repeat with **Cancel**. Each returns focus to the trigger
   and keeps the choices. Reopen and confirm. Expect focus on the trigger and **System**, **Solid**
   and **Standard** selected. Reload and verify the reset persists.

### Windows contrast themes

1. Select a non-solid background design in the app. On the approved host, record its existing
   settings. Open Windows **Settings → Accessibility → Contrast themes** and apply a dark theme such
   as **Night sky**. Repeat with a light theme such as **Desert**. On Windows 10, use **Ease of Access
   → High contrast**. [Microsoft contrast theme instructions](https://support.microsoft.com/en-us/accessibility/windows/change-color-contrast-in-windows)
2. In an Edge tab with DevTools media overrides off, confirm
   `matchMedia('(forced-colors: active)').matches` is `true`. Repeat the visual checks in the Windows
   app if it is part of the acceptance build. Expect the decorative pattern and previews to be
   suppressed while the saved design selection remains available.
3. Tab and arrow through theme and contrast radios, selectors, navigation, the player and reset.
   Expect separate selected and keyboard-focus indicators. Inspect a disabled control, such as an
   unavailable voice in the player's voice picker. It should remain identifiable and visually
   distinct from an enabled control. Read form labels, help text and modal content in both themes.
4. Play a sample with word timing in Reader, including Immersive Reader. Confirm the current
   sentence and current word can each be located and the surrounding prose remains readable. In
   Writing Desk, check text, caret and selection in both the visual editor and Markdown editor.
5. Restore the host's original contrast setting. When it was off, verify forced colors turn off and
   the saved background design returns. Close Speech Viewer and the disposable profile.
