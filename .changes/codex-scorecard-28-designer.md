---
bump: patch
desktop: changed
browser: changed
phone: limited: Voice Designer runs on the computer hosting TTSNative
website: unchanged
docs: changed
---

## Fixed

- Apply security updates to the optional Voice Designer engine.

## Technical

- Update the hash-pinned PyTorch, setuptools, and wheel artifacts in the separately downloaded Windows pack. Install the pinned packaging dependency before building offline sources.
- Document the remaining desktop and Voice Designer dependency findings from the Scorecard investigation.
