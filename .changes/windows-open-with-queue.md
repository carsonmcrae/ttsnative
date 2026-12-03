---
bump: patch
desktop: changed
browser: limited: Open with uses the installed Windows app
phone: limited: Open with uses the installed Windows app
website: unchanged
docs: changed
---

## Fixed

- Open several documents in the Windows app without losing earlier selections.

## Technical

- Process Windows Open With arguments in a bounded native queue. Keep the loopback import path and
  report unreadable files and excess selections after importing the other accepted files.
- Ensure the loopback import client can start before any updater request and in Store builds.
