---
bump: patch
desktop: changed
browser: limited: the updated Windows APIs are used by the desktop shell
phone: limited: the updated Windows APIs are used by the desktop shell
website: unchanged
docs: unchanged
---

## Technical

- Update the desktop shell to `windows-sys` 0.101.0 and use the byte-sized `DeleteFile` flag required by its Windows bindings.
