---
bump: patch
desktop: changed
browser: changed
phone: changed
website: unchanged
docs: changed
---

## Technical

- Remove expired npm and uv dependency cool-down exceptions while retaining the locked security fixes.
- The worker locks the same package versions. Its updated lock fingerprint can trigger the usual
  optional Chatterbox worker update prompt.
