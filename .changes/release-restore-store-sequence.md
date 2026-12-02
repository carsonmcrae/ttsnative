---
bump: patch
desktop: changed
browser: limited: security updates apply to the installed Windows app
phone: limited: security updates apply to the installed Windows app
website: unchanged
docs: changed
---

## Security & reliability

- Update libraries used by the Windows app to address two published security advisories.

## Technical

- Publish the verified direct release and website before submitting the unchanged Store package for separate Microsoft certification.
- Exercise Library address parsing with generated valid and invalid shelf identifiers in the web test suite.
- Update rustix from 1.1.5 to 1.1.6 (RUSTSEC-2026-0486) and Tokio from 1.53.2 to 1.53.3 (RUSTSEC-2026-0386).
