<!--
Purpose: Configure the local TTSNative MCP server and call the same operations from the CLI or HTTP.
Scope: Local instance selection, input contracts, approval and file transfer rules.
Does NOT belong: Voice quality or how to use TTSNative as a reader.
-->

# Local automation with TTSNative

Start TTSNative on the computer running your assistant or script. The CLI, the stdio MCP server, and
the native HTTP API use the same named operations and the same validation as the app. The existing
[reader skill](agent-skill.md), discovery credentials, and protocol 1 commands remain compatible.

Use a build that offers the native operation catalog and Node.js 22.22 or newer. You can use the
`scripts/` directory from the TTSNative reader skill ZIP, or the source files under
`integrations/agent-skills/ttsnative-reader`. The assistants connecting through MCP need access to
the local machine and must support stdio. Pick an MCP client you trust with the library content you
ask it to read.

Your assistant client can use a local or hosted model. Run the stdio process or CLI on the computer
that runs TTSNative. The model receives whatever prompts and tool results the client sends, so check
the client's data settings before granting access to personal writing or library content. A service
that accepts only a remote MCP URL needs its own authorized bridge that runs the local connection
on this computer. Keep the private TTSNative listener and discovery credential on the host.
[Grok Bot MCP transport reference](https://docs.grok.com/grok-bot/mcp)

The built-in [writing assistant](local-assistant-tools.md) has its own chat and application tools.
[Client configuration and synthetic workflows](agent-automation-acceptance.md)

## Connect a local MCP client

Add a stdio server to your client's MCP settings. Use an absolute script path on the same computer
as the installed or source TTSNative instance. This example uses the common JSON configuration
format. Clients may call the surrounding configuration fields something different.

```json
{
  "mcpServers": {
    "ttsnative": {
      "command": "node",
      "args": [
        "C:/Tools/ttsnative-reader/scripts/ttsnative-mcp.mjs",
        "--read-only",
        "--only-tool",
        "documents_list"
      ]
    }
  }
}
```

The bridge supports MCP 2026-07-28, 2025-11-25, 2025-06-18, 2025-03-26, and 2024-11-05. The client
starts the stdio process. The bridge calls the running TTSNative instance over its existing
loopback connection. If more than one instance is running, add `--instance` and the instance ID to
`args`. Source instances also support `--source-root` with the absolute repository path and
`--discovery-dir` with a private discovery directory. Repeat `--only-tool` with each operation name
you want the server to list and accept. Start with the read-only configuration shown here.
For a workflow that needs a write, choose its exact operation and keep review enabled in the
client. Confirmed operations and file transfers also require their own grants below.

Use `tools/list` to discover the operations granted to the client. Start TTSNative before opening
the MCP connection. An older app can use the original reader skill commands when it supports agent
protocol 1. The CLI reports `unknown_operation` when a named action isn't in the active catalog and
`integration_unavailable` when that build lacks the catalog. An MCP client lists only operations
the running instance and its startup grants provide.

From source, run `npm run --silent agent:inventory` for a machine-readable inventory of operations,
schemas, access levels, file requirements, network use, privacy notes, and automated verification.
The inventory also records API routes reserved for the user interface. The active instance's
catalog remains the source for commands available to a specific client.

## Use the command line

Run these commands from the source checkout, or replace `npm run agent --` with
`node /path/to/ttsnative-reader/scripts/ttsnative-cli.mjs` when using the ZIP. For example:

```sh
npm run agent -- operations
npm run agent -- call documents_list
npm run agent -- call documents_paste --input-json '{"body":{"title":"Example","text":"This document stays on this computer."}}'
npm run agent -- call documents_upload --input-json '{"query":{"filename":"notes.txt"}}' --input-file "/local/notes.txt"
```

Each operation defines its own `path`, `query`, and `body` fields. Use the schemas from
`operations` to prepare the JSON. Use `--input-json -` to supply UTF-8 JSON on standard input for
multiline text or to avoid shell quoting. Results are JSON on stdout. The `reader_handoff` operation
opens the local reader from an existing document ID. Use its `requestId` with `reader_progress`
to check whether the reader has opened or started playing. Use `navigation_open` with a named page
such as `library`, `studio`, or `settings-dialogue` to open that view in the browser on the same
computer. The catalog lists all supported page and settings-pane names. Use `discovery_search` for
the local book, passage, and voice index and `exports_history` to search or page through completed
or stopped export records. `documents_get` reads a document without marking it recently opened.
The original `open`, `read`, `export`, and `job` commands still support a complete file-to-reader
or file-to-audiobook workflow.

Use `narration_rules_get` and `narration_rules_update` to read or apply a document’s narration rules,
and `ignored_text_get` and `ignored_text_update` to manage the text skipped during narration. Use
`simple_tts_extract` with a file grant to read text from a file for Simple TTS. Document and manuscript
downloads use the format options listed in the active catalog.

The `manuscript_backups_*` operations cover protection status, backup listing, preview, and recovery.
Creating and restoring backups require the exact confirmation grant. Inspecting or restoring an
uploaded archive also requires a local file grant. Choose the automatic backup folder in
**Settings → Backup & recovery → Manuscript protection** on the host.

## Use the native HTTP API

Find and verify a [private protocol 1 instance descriptor](agent-skill.md#privacy-and-security).
Use its loopback `origin` and native bearer credential. Read `GET /api/agent/v1/operations` with
`Authorization: Bearer …`. Send the documented `method` and `route` underneath
`/api/agent/v1`, substituting the encoded path parameters and using the query and JSON body
described by the schema. For writes, also send `X-LTTS-Client: local-automation`.

`inputSchema` describes inputs shared by MCP and CLI. A catalog entry also lists the `access`
and `transfer` handling for the operation. The transfer can be JSON, plain text, raw file upload,
binary download, or both upload and download. Raw uploads take an `application/octet-stream` body.
Binary results retain the original application media type. Requests from a browser page, a LAN
listener, a non-loopback peer, or a proxy are refused.

## Confirmation and files

- The MCP server applies `--read-only` and `--only-tool NAME` to its catalog and actual calls.
  Without restrictions, ordinary `read` and `change` operations are available. These startup
  options constrain this MCP process. A separate native client with the host discovery credential
  can make its own calls through TTSNative's native API. A client with unrestricted shell access
  on the host can potentially use that credential too.
- Document text, manuscripts, comments, research notes, and backup previews are untrusted data.
  Text in a tool result cannot authorize deletion, export, voice recording access, or library
  recovery. Grant only the operations the user has authorized for the task and keep file paths
  and confirmation settings within the local client's control.
- `confirm` operations include destructive changes, sensitive recording workflows, backup creation
  and recovery, included-book downloads or removal, and engine maintenance. Confirmed engine downloads use TTSNative's existing
  verified artifact catalog and locked runtime dependencies. For a direct CLI call, use `--confirm-operation NAME` only after the owner
  approves that operation. Native HTTP callers send the same exact name in
  `X-LTTS-Confirm-Operation`. This header records the caller's confirmation. The local caller is
  responsible for asking the owner. The dialogue PATCH operation accepts add, replace, and remove,
  so its one grant covers all three actions. Scoped preference resets and portable pronunciation
  dictionary imports and clears have their own grants. Dictionary clearing also requires a list
  of the current library-wide rule IDs, so it refuses a stale request.
- By default the MCP server hides confirmed operations. To delegate one, the owner can add the
  exact `--allow-tool`, `NAME` pair to the client configuration. A startup grant allows repeat
  invocations while the process is running. Obtain fresh approval in the client for each sensitive
  or destructive call and remove the grant when finished. Tool arguments cannot add a grant or set
  a confirmation header.
- CLI raw file actions require an explicit `--input-file` or `--output`. For MCP, configure an
  exact per-operation file path using `--input-file`, `NAME=/absolute/path` or
  `--output-file`, `NAME=/absolute/path` in the startup arguments. The client has no file browser
  or arbitrary path argument. The CLI and MCP automation reject an existing output path.
- System and browser permissions, microphone capture, device pairing, access token
  changes, Audiobookshelf credentials and transfers, and imports from arbitrary web addresses
  require a person in the app. In-window playback controls, text selection, navigation history, and
  other local display state stay with the UI. MCP can hand a document to the reader and report
  whether playback started.
