// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Protect the direct installer and app contract for optional setup choices.
 * Scope: The exact component identifiers, install-mode guards and file format.
 * Does NOT belong: Bundle compilation or interactive Windows installer acceptance.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync(
  new URL('../../apps/desktop/windows/setup-components.nsh', import.meta.url),
  'utf8',
);
const hooks = readFileSync(
  new URL('../../apps/desktop/windows/hooks.nsh', import.meta.url),
  'utf8',
);
const tauri = JSON.parse(
  readFileSync(new URL('../../apps/desktop/src-tauri/tauri.conf.json', import.meta.url), 'utf8'),
);

test('the chooser offers each supported component with its own selection state', () => {
  assert.equal(tauri.bundle.windows.nsis.installMode, 'currentUser');
  assert.equal(tauri.bundle.windows.nsis.installerHooks, '../windows/hooks.nsh');
  assert.match(hooks, /!include "\$\{__FILEDIR__\}\\setup-components\.nsh"/);
  const controls = [
    ...source.matchAll(/!insertmacro TTSNATIVE_SETUP_CHECKBOX \d+u "[^"]+" (\$\w+) (\$\w+)/g),
  ];
  const options = [
    ...source.matchAll(/!insertmacro TTSNATIVE_SETUP_SELECTION (\$\w+) (\$\w+) "([^"]+)"/g),
  ];
  assert.deepEqual(
    options.map((option) => option[3]),
    ['piper', 'chatterbox', 'qwen-designer', 'kokoro-cuda', 'local-assistant'],
  );
  assert.deepEqual(
    controls.map((option) => option.slice(1, 3)),
    options.map((option) => option.slice(1, 3)),
  );
  assert.equal(new Set(options.map((option) => option[2])).size, 5);
  assert.match(source, /\$\{If\} \$\{STATE\} == \$\{BST_CHECKED\}\s+\$\{NSD_Check\} \$\{HANDLE\}/);
});

test('skip both display and handoff for silent, passive and updater invocations', () => {
  const start = source.indexOf('Function TTSNativeSetupChoices');
  const pre = source.slice(start, source.indexOf('FunctionEnd', start));
  const guard = pre.slice(0, pre.indexOf('nsDialogs::Create'));
  assert.match(guard, /\$\{If\} \$\{Silent\}\s+Abort/);
  for (const flag of ['/P', '/UPDATE']) {
    const parse = guard.split(JSON.stringify(flag))[1];
    assert.match(parse ?? '', /^\s+\$0\s+\$\{IfNot\} \$\{Errors\}\s+Abort/);
  }
  const record = source.slice(source.indexOf('!macro TTSNATIVE_RECORD_SETUP_COMPONENTS'));
  assert.match(
    record,
    /\$\{IfNot\} \$\{Silent\}\s+\$\{AndIf\} \$PassiveMode <> 1\s+\$\{AndIf\} \$UpdateMode <> 1\s+\$\{AndIf\} \$TtsSetupSelections != ""/,
  );
  assert.match(
    hooks,
    /!macro NSIS_HOOK_POSTINSTALL\b[\s\S]*?!insertmacro TTSNATIVE_RECORD_SETUP_COMPONENTS\s*!macroend/,
  );
  assert.doesNotMatch(
    pre,
    /\b(?:Exec(?:Wait|Shell)?|inetc::|nsisdl::|nsExec::|DownloadFiles|FileWrite)\b/i,
  );
});

test('the app receives one ASCII CRLF manifest after its temporary file closes', () => {
  assert.equal(Buffer.byteLength(source, 'utf8'), source.length);
  assert.match(
    source,
    /StrCpy \$0 "\$\{ID\}\$\\r\$\\n"\s+StrCpy \$TtsSetupSelections "\$TtsSetupSelections\$0"/,
  );
  assert.match(source, /FileWrite \$R1 "TTSNative-components-1\$\\r\$\\n\$TtsSetupSelections"/);
  assert.match(source, /GetTempFileName \$R0 "\$LOCALAPPDATA\\\$\{BUNDLEID\}"/);
  assert.match(
    source,
    /FileClose \$R1\s+\$\{IfNot\} \$\{Errors\}[\s\S]*?MoveFileExW\(w "\$R0", w "\$LOCALAPPDATA\\\$\{BUNDLEID\}\\setup-components\.txt", i 9\)/,
  );
});
