---
bump: patch
desktop: changed
browser: changed
phone: limited: writing model connections and native automation are available on the host computer
website: pending-release
docs: changed
---

## Fixed

- See where a custom writing request goes before sending it. Earlier chat is shared only when you choose to include it.
- Clear a saved model key without removing the connection, and stop an active custom request from the assistant.

## Technical

- Verify and cancel custom provider requests against the exact connection revision.
- Generate the CLI and MCP capability inventory, and require an explicit automation decision for new API routes.
- Require an automation review for changed application capabilities and record the remaining Windows assistant acceptance checks.
