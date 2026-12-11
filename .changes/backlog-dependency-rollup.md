---
bump: patch
desktop: changed
browser: changed
phone: changed
website: unchanged
docs: changed
---

## Technical

- Roll in the Cargo, GitHub Actions, Python, and npm updates from Dependabot PRs #143–#149.
- Use filelock 4.3.0 in the server and resolve the affected minimatch 11 dependencies to 11.0.5.
- Pin the optional Windows Voice Designer runtime to patched CPython 3.11.18.
- Remove the unused Gradio demo dependencies from the Chatterbox lock.
