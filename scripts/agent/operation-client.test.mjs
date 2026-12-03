// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify named CLI operations and real MCP subprocess transport.
 * Scope: Loopback fixture, protocol negotiation, grants and existing-file protection.
 * Does NOT belong: Production backend or real voice verification.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { fixture, TOKEN } from './client-fixture.mjs';
import { automation as main } from '../../integrations/agent-skills/ttsnative-reader/scripts/ttsnative-cli.mjs';

const server = new URL(
  '../../integrations/agent-skills/ttsnative-reader/scripts/ttsnative-mcp.mjs',
  import.meta.url,
);
const cli = new URL(
  '../../integrations/agent-skills/ttsnative-reader/scripts/ttsnative-cli.mjs',
  import.meta.url,
);
const empty = { type: 'object', properties: {}, additionalProperties: false };
const modern = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
};

/** @param {string} name @param {string} method @param {string} access @param {string} transfer @param {object} [schema] */
function operation(name, method, access, transfer, schema = empty) {
  return {
    name,
    method,
    access,
    transfer,
    route: '/actions/' + name,
    inputSchema: schema,
    description: name,
  };
}

const operations = [
  operation('documents_list', 'GET', 'read', 'json', {
    ...empty,
    properties: {
      query: { properties: { workId: { anyOf: [{ type: 'string' }, { type: 'null' }] } } },
    },
  }),
  operation('documents_paste', 'POST', 'change', 'json', {
    ...empty,
    properties: { body: { type: 'object' } },
  }),
  operation('documents_delete', 'DELETE', 'confirm', 'json'),
  operation('documents_upload', 'POST', 'change', 'upload'),
  operation('exports_download', 'GET', 'read', 'download'),
];

/** @param {URL} script @param {string[]} args @param {string} input */
async function runClient(script, args, input) {
  const child = spawn(process.execPath, [fileURLToPath(script), ...args], {
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 15_000,
  });
  let stdout = '',
    stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk) => {
    stdout += chunk;
  });
  child.stderr.setEncoding('utf8').on('data', (chunk) => {
    stderr += chunk;
  });
  child.stdin.end(input);
  const [status] = await once(child, 'close');
  assert.equal(stderr, '');
  assert(!stdout.includes(TOKEN));
  return { status, stdout };
}

/** @param {string} discovery @param {object[]} messages @param {string[]} [extra] */
async function exchange(discovery, messages, extra = []) {
  const { status, stdout } = await runClient(
    server,
    ['--discovery-dir', discovery, ...extra],
    messages.map((message) => JSON.stringify(message)).join('\n') + '\n',
  );
  assert.equal(status, 0);
  return stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

/** @param {number} id @param {string} method @param {object} [params] */
const rpc = (id, method, params = {}) => ({ jsonrpc: '2.0', id, method, params });

test('CLI discovers, validates, and calls only explicit operations', async (t) => {
  const { discovery, model, requests } = await fixture(t);
  model.operations = operations;
  const discover = ['--discovery-dir', discovery];
  const catalog = await main(['operations', ...discover]);
  assert.equal(catalog.status, 'success');
  const nullable = await main([
    'call',
    'documents_list',
    '--input-json',
    '{"query":{"workId":null}}',
    ...discover,
  ]);
  assert.equal(nullable.status, 'success');
  const paste = await main([
    'call',
    'documents_paste',
    '--input-json',
    '{"body":{"text":"Local."}}',
    ...discover,
  ]);
  assert.deepEqual(paste, {
    status: 'success',
    code: 'operation_completed',
    data: { received: { text: 'Local.' } },
  });
  const denied = await main(['call', 'documents_delete', ...discover]);
  assert.equal(denied.code, 'operation_confirmation_required');
  const confirmation = await main([
    'call',
    'documents_delete',
    '--confirm-operation',
    'documents_delete',
    ...discover,
  ]);
  assert.equal(confirmation.status, 'success');
  assert.equal(requests.at(-1)?.headers['x-ltts-confirm-operation'], 'documents_delete');
  const unknown = await main(['call', 'unregistered_request', ...discover]);
  assert.equal(unknown.code, 'unknown_operation');
  assert(!requests.some((request) => request.path.endsWith('unregistered_request')));
});

test('CLI accepts long UTF-8 JSON from stdin and rejects invalid input before calling an action', async (t) => {
  const { discovery, model, requests } = await fixture(t);
  model.operations = operations;
  const args = ['call', 'documents_paste', '--input-json', '-', '--discovery-dir', discovery];
  const text = 'Ω🌲\n"'.repeat(300_000);
  const written = await runClient(cli, args, JSON.stringify({ body: { text } }));
  assert.equal(written.status, 0);
  assert.equal(JSON.parse(written.stdout).data.received.text, text);
  const invalid = await runClient(cli, args, '{');
  assert.equal(invalid.status, 1);
  assert.equal(JSON.parse(invalid.stdout).code, 'invalid_operation_input');
  assert.equal(requests.filter(({ path }) => path === '/actions/documents_paste').length, 1);
});

test('modern MCP exchanges named tools over stdio, with default restrictions', async (t) => {
  const { discovery, model } = await fixture(t);
  model.operations = operations;
  const messages = await exchange(discovery, [
    rpc(1, 'server/discover', { _meta: modern }),
    rpc(2, 'tools/list', { _meta: modern }),
    rpc(3, 'tools/call', { _meta: modern, name: 'documents_delete', arguments: {} }),
    rpc(4, 'tools/call', {
      _meta: modern,
      name: 'documents_paste',
      arguments: { body: { text: 'Written locally.' } },
    }),
    rpc(5, 'tools/call', {
      _meta: modern,
      name: 'documents_paste',
      arguments: { inputFile: 'C:/example.txt' },
    }),
  ]);
  assert.deepEqual(messages[0].result.capabilities, { tools: {} });
  assert.equal(messages[0].result.resultType, 'complete');
  assert.deepEqual(
    messages[1].result.tools.map((/** @type {{ name: string }} */ tool) => tool.name),
    ['documents_list', 'documents_paste'],
  );
  assert.equal(messages[2].error.code, -32602);
  assert.equal(messages[3].result.isError, false);
  assert.deepEqual(JSON.parse(messages[3].result.content[0].text), {
    received: { text: 'Written locally.' },
  });
  assert.equal(JSON.parse(messages[4].result.content[0].text).code, 'invalid_operation_input');
});

test('MCP tool selection restricts both discovery and calls without granting confirmation', async (t) => {
  const { discovery, model, requests } = await fixture(t);
  model.operations = operations;
  const selected = ['documents_list', 'documents_paste', 'documents_delete'];
  const args = selected.flatMap((name) => ['--only-tool', name]);
  const params = { _meta: modern };
  const text = 'み'.repeat(1_050_000);
  const deletion = rpc(3, 'tools/call', { ...params, name: 'documents_delete' });
  const messages = [
    rpc(1, 'tools/list', params),
    rpc(2, 'tools/call', { ...params, name: 'documents_paste', arguments: { body: { text } } }),
    deletion,
  ];
  const [list, paste, del] = await exchange(discovery, messages, args);
  assert.deepEqual(
    list.result.tools.map((/** @type {{name:string}} */ item) => item.name),
    selected.slice(0, 2),
  );
  assert.equal(paste.result.isError, false);
  assert.equal(JSON.parse(paste.result.content[0].text).received.text, text);
  assert.equal(del.error.code, -32602);
  const [readOnly, denied] = await exchange(discovery, messages, [
    ...args,
    '--read-only',
    '--allow-tool',
    'documents_delete',
  ]);
  assert.deepEqual(
    readOnly.result.tools.map((/** @type {{name:string}} */ item) => item.name),
    [selected[0]],
  );
  assert.equal(denied.error.code, -32602);
  const [restricted] = await exchange(
    discovery,
    [messages[1] ?? {}],
    ['--only-tool', 'documents_list'],
  );
  assert.equal(restricted.error.code, -32602);
  assert.equal(requests.filter(({ path }) => path.startsWith('/actions/')).length, 1);
  const [confirmed] = await exchange(
    discovery,
    [deletion],
    [...args, '--allow-tool', 'documents_delete'],
  );
  assert.equal(confirmed.result.isError, false);
  assert.equal(requests.at(-1)?.headers['x-ltts-confirm-operation'], 'documents_delete');
});

test('handshake MCP honors exact local file grants and refuses overwrite', async (t) => {
  const { discovery, model, root, requests } = await fixture(t);
  model.operations = operations;
  const input = path.join(root, 'input.txt'),
    output = path.join(root, 'output.wav');
  await fs.writeFile(input, 'Local file content');
  const messages = await exchange(
    discovery,
    [
      rpc(1, 'initialize', {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'test', version: '1' },
      }),
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      rpc(2, 'tools/call', { name: 'documents_upload' }),
      rpc(3, 'tools/call', { name: 'exports_download' }),
      rpc(4, 'tools/call', { name: 'exports_download' }),
    ],
    ['--input-file', 'documents_upload=' + input, '--output-file', 'exports_download=' + output],
  );
  assert.equal(messages[0].result.protocolVersion, '2025-11-25');
  assert.equal(messages[1].result.isError, false);
  const upload = requests.find((request) => request.path.endsWith('/documents_upload'));
  assert.equal(upload?.body.toString(), 'Local file content');
  assert.equal(upload?.headers['content-type'], 'application/octet-stream');
  assert.equal(messages[2].result.isError, false);
  assert.equal((await fs.readFile(output, 'utf8')).slice(0, 4), 'RIFF');
  assert.equal(JSON.parse(messages[3].result.content[0].text).code, 'output_exists');
  assert.equal(requests.filter((request) => request.path.endsWith('/exports_download')).length, 1);
});

test('named downloads save the app’s text and document formats and reject unexpected media', async (t) => {
  const { discovery, model, root } = await fixture(t);
  const name = 'documents_export_text';
  model.operations = [operation(name, 'GET', 'confirm', 'download')];
  const formats = [
    'application/pdf',
    'application/epub+zip',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/markdown',
    'text/html',
    'application/json',
  ];
  for (const [index, mediaType] of formats.entries()) {
    const output = path.join(root, `export-${index}`);
    model.downloads.set('/actions/' + name, {
      mediaType: `${mediaType}; charset=utf-8`,
      body: 'sample',
    });
    const result = await main([
      'call',
      name,
      '--confirm-operation',
      name,
      '--output',
      output,
      '--discovery-dir',
      discovery,
    ]);
    if (mediaType === 'application/json') {
      assert.equal(result.code, 'unexpected_media_type');
      await assert.rejects(fs.stat(output), { code: 'ENOENT' });
    } else {
      assert.deepEqual(result, {
        status: 'success',
        code: 'operation_completed',
        data: { output, bytes: 6, mediaType },
      });
      assert.equal(await fs.readFile(output, 'utf8'), 'sample');
    }
  }
});

test('CLI navigation reuses the local browser opener with a fixed path', async (t) => {
  const { discovery, model } = await fixture(t);
  model.operations = [
    operation('navigation_open', 'POST', 'change', 'json', {
      ...empty,
      properties: { body: { type: 'object' } },
    }),
  ];
  const invoked = /** @type {string[][]} */ ([]);
  const paths = ['/settings#dialogue', '/simple-tts', '/write', '/help'];
  for (const target of [...paths, '//example.invalid/help']) {
    model.navigationPath = target;
    const result = await main(['call', 'navigation_open', '--discovery-dir', discovery], {
      launch: async (_executable, params) => {
        invoked.push(params);
        return true;
      },
    });
    if (paths.includes(target)) {
      assert.deepEqual(result, {
        status: 'success',
        code: 'operation_completed',
        data: { path: target, status: 'opening' },
      });
      assert.match(invoked.at(-1)?.at(-1) ?? '', /^http:\/\/127\.0\.0\.1:\d+\//);
      assert((invoked.at(-1)?.at(-1) ?? '').endsWith(target));
    } else assert.equal(result.code, 'invalid_navigation_target');
  }
  assert.equal(invoked.length, paths.length);
});
