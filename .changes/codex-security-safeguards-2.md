---
bump: patch
desktop: changed
browser: changed
phone: changed
website: unchanged
docs: changed
---

## Fixed

- Fix a security issue when opening compressed documents in the Windows app and its browser and phone sessions.

## Technical

- Bundle CPython 3.12.16 through uv 0.13.8 and require complete dependency lock and advisory evidence.
- Pin the Windows desktop shell's JSON parser to serde_json 1.0.157 for two RustSec fixes.
