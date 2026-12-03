// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Shared synthetic assistant data for browser unit tests.
 * Scope: Setup response and the exact wire representation of a chat stream.
 * Does NOT belong: Making local runtime calls.
 */
export const model = 'writer:small';
export const anotherModel = 'writer:medium';

export function runtimeSetup(
  state = 'ready',
  names = [model],
  verified = true,
  toolsVerified = false,
) {
  return {
    runtime: { state, provider: 'ollama', models: names.map((name) => ({ name })) },
    installerUrl: 'https://ollama.com/download/OllamaSetup.exe',
    verified: verified
      ? names.map((name) => ({ provider: 'ollama', model: name, toolsVerified }))
      : [],
    recommendations: [
      {
        name: 'qwen3:1.7b',
        label: 'Qwen3 1.7B',
        downloadBytes: 1e9,
        diskBytes: 2e9,
        ramBytes: 4e9,
        vramBytes: 3e9,
        recommended: true,
        use: 'Quick drafts.',
        speed: 'Low memory.',
      },
    ],
  };
}

export function assistantStream(reply: Record<string, unknown>, before: unknown[] = []) {
  const records =
    [...before, { type: 'result', reply }].map((event) => JSON.stringify(event)).join('\n') + '\n';
  return new Response(records, { headers: { 'Content-Type': 'application/x-ndjson' } });
}
