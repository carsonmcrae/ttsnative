---
bump: patch
desktop: changed
browser: changed
phone: changed
website: unchanged
docs: changed
---

## Fixed

- Closing a dialog returns keyboard focus to the control that opened it so you can keep working from the same place.
- Long document and voice filenames, Assistant previews, and error messages wrap on small screens.
- The audio mixer stays within short windows, including when you open it from the phone-sized player.
- The desktop update notice leaves room for the rest of the app when a release has long notes.
- Reader headings and controls fit narrow windows, and hovered primary buttons are easier to read in the dark theme.
- Navigating Help and Settings by keyboard keeps focus in a useful place.

## Technical

- Exercise reflow, overlay focus and feedback through shared components and populated Playwright workflows.
