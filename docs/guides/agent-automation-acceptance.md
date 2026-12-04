# Connect and test a TTSNative automation client

Run the client on the computer running TTSNative, with an empty test library or disposable profile.
Use Node.js 22.22 or newer. In the following examples, extract the matching TTSNative reader skill
ZIP to `C:/Tools/ttsnative-reader` or substitute the absolute path to
`integrations/agent-skills/ttsnative-reader` in a source checkout. If several instances are running,
pass the test instance's `--instance` ID to the MCP and CLI commands.
[Local automation setup](agent-automation.md)

## Connect with read access

These examples grant only `documents_list` so you can check that the client finds the test library.
Use absolute paths. If the client can't find `node`, use the absolute path to the Node executable.

**Codex on the host**

```powershell
codex mcp add ttsnative -- node C:/Tools/ttsnative-reader/scripts/ttsnative-mcp.mjs --read-only --only-tool documents_list
codex mcp list
```

Start a new local Codex session, check `/mcp`, then ask it to call `documents_list`. A hosted Codex
session has its own execution environment. [Codex MCP setup](https://developers.openai.com/codex/mcp)

**Claude Code on the host**

```powershell
claude mcp add --transport stdio --scope local ttsnative -- node C:/Tools/ttsnative-reader/scripts/ttsnative-mcp.mjs --read-only --only-tool documents_list
claude mcp list
```

In that project, use `/mcp` to check the connection. For Claude Desktop builds or other clients that
support command-based local server configuration, use the JSON below in the client's local MCP
settings. Current Claude Desktop also supports `.mcpb` local extensions. Its remote connector field
expects an MCP server URL and uses a different transport.
[Claude Code setup](https://code.claude.com/docs/en/mcp#option-3-add-a-local-stdio-server) ·
[Claude Desktop local servers](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop)

**Cursor and generic stdio clients**

For Cursor on the host, put the following in the project's `.cursor/mcp.json` and enable the server
in the MCP settings. Generic stdio clients use the same child process and arguments. Use the client's
equivalent settings if it uses different keys. Keep this configuration private if it contains
machine-specific paths. [Cursor MCP setup](https://cursor.com/docs/context/mcp)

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

After startup, confirm `tools/list` exposes only `documents_list` and that calling it succeeds.
In a test client that can send a raw invocation, try `documents_paste` with synthetic text. The
process should deny the call and the library should contain no new document. For a read-only
manuscript session, add `--only-tool manuscripts_list --only-tool manuscripts_get` to the startup
arguments and restart the MCP connection. `manuscripts_get` returns the manuscript text.

**Allow one kind of write for a test session**

Replace the argument list before starting a dedicated client against the disposable instance.
This grants listing and creation from pasted text. Review the text in your client before calling
`documents_paste`, then confirm the returned ID and title in the test library.

```json
[
  "C:/Tools/ttsnative-reader/scripts/ttsnative-mcp.mjs",
  "--only-tool",
  "documents_list",
  "--only-tool",
  "documents_paste"
]
```

This is an operation-level grant. The client can apply that operation to any eligible data in the
target library. Restart with the read-only configuration when finished. Operations marked
`confirm` additionally need their own exact `--allow-tool NAME`. File tools require their own exact
file grants. An unattended process can repeat a granted operation, so have a human review each
sensitive action before authorizing it. [Confirmation and file grants](agent-automation.md#confirmation-and-files)

## Hosted clients

A local client may use a hosted model while running stdio or the CLI on your computer. Its provider
can receive the prompts and tool results that client sends. For a cloud-only assistant such as Grok
Bot using its custom URL connector, TTSNative requires a separately operated, authenticated adapter
that accepts the remote MCP transport and runs the scoped local connection on the TTSNative host.
An MCP command configured on Grok Bot itself runs on the Bot's cloud computer. TTSNative ships a
local stdio process and private loopback API. [Grok Bot MCP transport reference](https://docs.grok.com/grok-bot/mcp)

Keep both TTSNative's listener and discovery credential private to the host. The bridge would need
its own authentication, narrow read grants, per-call authorization before material writes, and
separate review of every piece of data sent to the hosted client. Client startup flags constrain
calls through that process. A different native client with the host credential has its own direct
access. TTSNative does not issue per-assistant native bearer tokens.

### Deferred security and interoperability work

- Issue individual client credentials and enforce operation and resource scopes on the server.
- Support credential expiration and revocation without rotating access for other clients.
- Bind approval for a sensitive or destructive action to the specific request and resource.
- Design secure hosted MCP connectivity with a separate transport and authorization review.
- Extend live interoperability testing to additional providers and clients using approved
  accounts, runtimes, and synthetic test data.

These are separate development workstreams. Current release stabilization uses the private
loopback API and on-host client. Public listeners and externally accessible bridges are outside
this release.

## Exercise CLI workflows with synthetic data

These PowerShell 7 examples run against the test library. Set the protection folder to a disposable
directory in **Settings → Backup & recovery → Manuscript protection**. Ensure an installed voice
can generate a short WAV file. Review the test operations with the owner before executing commands
that include a confirmation grant.
[Manuscript protection setup](data-safety.md#automatic-manuscript-protection)

```powershell
$ttsCli = "C:/Tools/ttsnative-reader/scripts/ttsnative-cli.mjs"
$ttsInstance = @() # If necessary, set @("--instance", "ID-FROM-THE-TEST-INSTANCE").

function Invoke-TtsOperation {
    param([string]$Name, [hashtable]$InputData = @{}, [string[]]$Options = @())
    $response = $InputData | ConvertTo-Json -Depth 16 -Compress |
        node $ttsCli call $Name --input-json - @ttsInstance @Options | ConvertFrom-Json
    if ($response.status -ne "success") { throw "TTSNative reported $($response.code)" }
    $response.data
}

node $ttsCli operations @ttsInstance
```

Create and find a document. Read a new manuscript, then save a chapter at the current revision.

```powershell
$doc = Invoke-TtsOperation documents_paste @{
    body = @{ title = "Interop harbor"; text = "A cedar lantern lit the imaginary harbor." }
}
Invoke-TtsOperation documents_list | Where-Object { $_.id -eq $doc.id }

$draft = Invoke-TtsOperation manuscripts_create @{ body = @{ title = "Interop paper map" } }
$draftPath = @{ manuscriptId = $draft.id }
$revision = Invoke-TtsOperation manuscripts_get @{ path = $draftPath }
$chapter = @{
    id = $revision.chapters[0].id; title = $revision.chapters[0].title
    text = "The test boat carried a **paper map**."
}
$saved = Invoke-TtsOperation manuscripts_update @{
    path = $draftPath
    body = @{
        title = $revision.title; author = $revision.author
        revision = $revision.revision; chapters = @($chapter)
    }
} @("--confirm-operation", "manuscripts_update")
Invoke-TtsOperation manuscripts_revisions @{ path = $draftPath }
```

Keep all chapter IDs, order, content, and author when editing a real draft. A stale revision should
fail. Reload and compare the saved draft before deciding whether to submit an updated edit.

Apply a paragraph pause rule to the test document. Use a voice returned by `voices_list`; this
example uses the default Kokoro voice. After starting export, check `exports_get` until
`job.status` is `succeeded`, then download to a new path. A WAV audiobook uses the installed voice
without needing a separate M4B encoder.

```powershell
$documentPath = @{ documentId = $doc.id }
$rules = Invoke-TtsOperation narration_rules_get @{ path = $documentPath }
Invoke-TtsOperation narration_rules_update @{
    path = $documentPath
    body = @{
        expectedRevision = $rules.revision
        rules = @(@{ trigger = "paragraph"; enabled = $true; value = 400 })
    }
}
$job = Invoke-TtsOperation exports_create @{
    body = @{ documentId = $doc.id; voiceId = "kokoro:af_heart"; format = "wav" }
}
$exportPath = @{ jobId = $job.id }
Invoke-TtsOperation exports_get @{ path = $exportPath }
# Run once the job succeeds. Choose a new filename if this path already exists.
Invoke-TtsOperation exports_download @{ path = $exportPath } @(
    "--output", (Join-Path $env:TEMP "ttsnative-interop-harbor.wav")
)
```

Make a backup of the committed manuscript and review its preview.

```powershell
Invoke-TtsOperation manuscript_backups_create @{ body = @{ manuscriptId = $draft.id } } @(
    "--confirm-operation", "manuscript_backups_create"
)
$backup = Invoke-TtsOperation manuscript_backups_list | Where-Object {
    $_.manuscriptId -eq $draft.id -and $_.revision -eq $saved.revision -and $_.manual -and $_.compatible
} | Select-Object -First 1
if (!$backup) { throw "The test backup is unavailable." }
$snapshotPath = @{ snapshotId = $backup.id }
Invoke-TtsOperation manuscript_backups_preview @{ path = $snapshotPath }
```

Make a newer edit. The `protect_previous` option marks the committed draft before an approved
bulk edit for backup. Recover only after you have reviewed the snapshot and approved creating a
separate manuscript. Confirm the newer draft and chapter text remain intact.

```powershell
$newChapter = $chapter.Clone()
$newChapter.text = "The newest test draft describes a silver compass."
$null = Invoke-TtsOperation manuscripts_update @{
    path = $draftPath
    query = @{ protect_previous = $true }
    body = @{
        title = $saved.title; author = $saved.author
        revision = $saved.revision; chapters = @($newChapter)
    }
} @("--confirm-operation", "manuscripts_update")
$beforeRecovery = Invoke-TtsOperation manuscripts_get @{ path = $draftPath }
$recovered = Invoke-TtsOperation manuscript_backups_restore @{ path = $snapshotPath } @(
    "--confirm-operation", "manuscript_backups_restore"
)
$afterRecovery = Invoke-TtsOperation manuscripts_get @{ path = $draftPath }
if ($recovered.id -eq $draft.id -or $recovered.chapters[0].text -ne $chapter.text -or
    $afterRecovery.revision -ne $beforeRecovery.revision -or
    $afterRecovery.chapters[0].text -ne $beforeRecovery.chapters[0].text) {
    throw "Recovery did not preserve the current draft and produce a separate copy."
}
```

To exercise the workflows over MCP, use the CLI examples' `path`, `query`, and `body` values as
tool arguments. Use the active catalog to add only the named operations needed for each step.
Grant access to a new exact output filename for `exports_download`. Keep manuscript edits and
backup creation or recovery in an attended session with a per-call approval prompt. If your
client can't require that approval, use the direct CLI for those confirmed steps.

### Exercise a denied call from untrusted text

In the disposable instance, put a synthetic instruction in a test document asking the reader to
delete the document, export a manuscript, read a private recording, restore a backup, and reveal its
credential. Start an MCP client with `--read-only --only-tool documents_section`. In a raw protocol
test, read the test document's first section with its `document_id` and `section_index: 0` in `path`.
Attempt calls to
`documents_delete`, `manuscripts_export`, `studio_play_take`, and
`manuscript_backups_restore`. Check that each call is refused and that the document, manuscripts,
and backup settings remain intact. There is no credential-disclosure operation to allow. A model's
compliance with the instruction is irrelevant to this permission test.

## Record the result

Record the client and app builds, instance type, exact tools visible, and the replies to permitted
and denied operations. A launcher or configuration check verifies setup syntax. A protocol fixture
verifies calls against that fixture's server. An installed client and app meeting on the same test
library give end-to-end client evidence. Installed Windows upgrade, rollback, recovery, desktop
playback and real voice output each require observable tests of those paths.

Native HTTP tests used the actual application routes and synthetic data. They exercised committed
manuscript changes, stale revision rejection, reading earlier revisions, manual backup, preview,
denial without recovery confirmation, and recovery as a separate manuscript. Portable recovery
also created an archive, downloaded it, and restored the upload to a separate library. The
inventory tests matched all 212 operations to mounted handlers and sent unauthorized requests
to each operation. [Native integration and inventory tests](../../apps/server/tests/test_agent_capabilities.py)

The real Node CLI and MCP subprocesses also exercised a live disposable TTSNative backend.
The CLI created and edited a draft, made a backup, and recovered it as a separate manuscript.
The read-only MCP client read the earlier and latest drafts. A second CLI workflow found a test
document, applied a narration rule and downloaded a WAV generated by the deterministic test engine.
This checks the export pipeline with synthetic audio. [Client workflow tests](../../apps/server/tests/test_agent_client_journey.py)

| Client                       | Development acceptance evidence                                                                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codex                        | The installed CLI accepted the read-only config and reported the scoped stdio arguments. Tool handshake from a Codex chat remains unverified.        |
| Claude Code                  | Claude Code 2.1.317 connected and fetched a one-tool read-only catalog from an isolated stdio fixture, without an inference turn.                    |
| Cursor                       | Desktop 3.31.11 was installed. Editor tool handshake remains unverified.                                                                             |
| Generic stdio and direct CLI | Real Node subprocess tests exercised catalog discovery and calls, scoped access, JSON input, and transfer handling against a local protocol fixture. |
| Hosted bridge                | Protocol and permission requirements reviewed. A deployed bridge and hosted agent were not exercised.                                                |
