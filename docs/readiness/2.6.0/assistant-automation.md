# Assistant and automation acceptance

**Active Development owns the remaining checks for 2.6.0.** Record results in the integrated
acceptance record with the exact candidate commit, installer hash, channel, Windows version,
runtime or client version, and what was observed. Use disposable profiles and synthetic data.

## Before release

- [ ] **Windows Direct and Store.** Exercise the assistant on the installed candidate in each
      channel. Verify connection testing and activation against a disposable custom endpoint, endpoint
      disclosure, consent, opt-in history and excerpt sharing, streaming, and cancellation.
- [ ] **Upgrade and rollback.** Verify provider settings, last native selection and host-stored
      credentials through upgrade and supported rollback. Record the behavior and recovery path for
      older versions that cannot use a custom connection. Exercise **Clear saved key** and
      **Disconnect** with a disposable credential.
      [Windows compatibility record](../../guides/windows-version-compatibility.md#custom-writing-model)
- [ ] **Portable backup privacy.** Inspect a Complete portable backup for absence of the credential
      and connection file. Restore into a fresh profile and confirm that it requires reconfiguration
      and verification. Check that the original profile retains its connection.
- [ ] **Integrated privacy and security.** Use synthetic sentinels to verify the outbound request
      and credential redaction. Check paired-device and cross-origin rejection, stale connection
      revisions, cancellation, and scoped CLI and MCP authorization.
- [ ] **Genuine local model.** Run a short writing and streaming smoke test with an installed local
      model, preferably Ollama in local-only mode. Record the model ID and observed result.
      [Provider test procedure](../../guides/writing-model-compatibility.md#smoke-test-a-provider)
- [ ] **Built-in application commands.** With model inference disabled, verify that the assistant
      can find a synthetic document and that an approved manuscript creation still works.
- [ ] **Integrated capability parity.** Run the normal inventory and parity tests on the combined
      branch. Review the generated inventory and the dispositions for changed routes.
      [Engineering requirements](../../../CONTRIBUTING.md#automation-disposition)
- [ ] **Consolidated validation and PR.** Run the full branch gates and prepare the consolidated PR.

Hosted account smoke tests can remain pending for 2.6.0 when the installed custom endpoint passes
integrated acceptance and the [provider matrix](../../guides/writing-model-compatibility.md) records
the unverified providers. Use approved credentials and authorized usage only. Record configuration
checks, protocol fixture results, and end-to-end client results separately.

## Development evidence

[719eaeda](https://github.com/carsonmcrae/ttsnative/commit/719eaeda0ba5e006c825ae9e16bc9bae4dcb02ed)
introduced custom endpoints and expanded the operation catalog.
[fd8c9599](https://github.com/carsonmcrae/ttsnative/commit/fd8c959918fe644e6366155d3fe936cf43d0c5ca)
added revision-bound consent, credential and cancellation hardening, and automated parity validation.

Focused checks passed for 52 web tests, five Chromium assistant cases, 117 provider and assistant
server tests, seven error-log regressions, six inventory tests, ten client-operation tests, and
two CLI and MCP workflows against a disposable backend. The workflows used synthetic audio.
Claude Code fetched a read-only fixture catalog, and Codex accepted the scoped configuration.
The writing test used a simulated model endpoint. Live provider verification remains open.

Generate the full capability inventory with `npm run --silent agent:inventory`. See the
[client acceptance guide](../../guides/agent-automation-acceptance.md) for repeatable workflows and
[deferred security work](../../guides/agent-automation-acceptance.md#deferred-security-and-interoperability-work).
