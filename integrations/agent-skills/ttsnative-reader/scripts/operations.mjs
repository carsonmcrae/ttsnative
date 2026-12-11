// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Call one named, authenticated TTSNative operation from the CLI or MCP.
 * Scope: Catalog validation, argument serialization and explicitly named local file transfers.
 * Does NOT belong: Free-form HTTP, filesystem browsing or feature validation.
 */
import { createWriteStream, promises as fs } from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import {
  ClientError,
  adviseLargeUpload,
  localPath,
  launch,
  loopback,
  openUpload,
  reader,
  readJson,
  request,
} from './ttsnative.mjs';

/** @typedef {Parameters<typeof request>[0]} Instance */
/** @typedef {Record<string,unknown>} MapObject */
/** @typedef {{name:string,description:string,method:string,route:string,access:string,transfer:string,network?:boolean,inputSchema:MapObject}} Operation */
/** @typedef {{input?:string,output?:string,confirm?:string,launch?:typeof launch,uploadWarning?:{bytes:number,progress:(event:object)=>void}}} LocalOptions */
const OPERATION_NAME = /^[a-z][a-z0-9_]{0,59}$/;
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const SECTIONS = ['path', 'query', 'body'];
const ID = /^[0-9a-f]{32}$/;
const DOWNLOAD_TYPES = new Set([
  'application/epub+zip',
  'application/octet-stream',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip',
  'text/html',
  'text/markdown',
  'text/plain',
]);
// Allow full document sections and large edits while bounding buffered messages.
export const OPERATION_JSON_LIMIT = 16 * 1024 * 1024;

/** @param {unknown} value @returns {value is MapObject} */
export function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown} value @returns {value is Operation} */
function isOperation(value) {
  if (!record(value) || typeof value.name !== 'string' || !OPERATION_NAME.test(value.name))
    return false;
  return (
    typeof value.route === 'string' &&
    new RegExp('^/actions/' + value.name + '(?:/\\{[a-z][a-z0-9_]*\\})*$').test(value.route) &&
    typeof value.method === 'string' &&
    METHODS.includes(value.method) &&
    typeof value.description === 'string' &&
    typeof value.access === 'string' &&
    ['read', 'change', 'confirm'].includes(value.access) &&
    typeof value.transfer === 'string' &&
    ['json', 'upload', 'download', 'upload_download', 'text'].includes(value.transfer) &&
    record(value.inputSchema) &&
    value.inputSchema.type === 'object'
  );
}

/** @param {Instance} instance @returns {Promise<Operation[]>} */
export async function operationCatalog(instance) {
  const result = /** @type {{catalogVersion:number,operations:unknown[]}} */ (
    await readJson(await request(instance, '/operations'))
  );
  if (
    result?.catalogVersion !== 1 ||
    !Array.isArray(result.operations) ||
    !result.operations.every(isOperation) ||
    new Set(result.operations.map(({ name }) => name)).size !== result.operations.length
  )
    throw new ClientError('invalid_operation_catalog');
  return result.operations;
}

/** @param {unknown} value @returns {value is string|number|boolean} */
function scalar(value) {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

/** @param {Operation} operation @param {MapObject} pathValues */
function operationPath(operation, pathValues) {
  const parameters = new Set();
  const pathname = operation.route.replace(/\{([a-z][a-z0-9_]*)\}/g, (_, name) => {
    const value = pathValues[name];
    if (!scalar(value)) throw new ClientError('invalid_operation_path');
    const segment = String(value);
    if (
      !segment ||
      /[/\\]/.test(segment) ||
      ['.', '..'].includes(segment) ||
      [...segment].some((character) => character.charCodeAt(0) < 32)
    )
      throw new ClientError('invalid_operation_path');
    parameters.add(name);
    return encodeURIComponent(segment);
  });
  if (Object.keys(pathValues).length !== parameters.size)
    throw new ClientError('invalid_operation_path');
  return pathname;
}

/** @typedef {{properties?:MapObject,required?:string[]}} QuerySchema */

/** @param {unknown} schema */
function nullable(schema) {
  return (
    record(schema) &&
    Array.isArray(schema.anyOf) &&
    schema.anyOf.some((item) => record(item) && item.type === 'null')
  );
}

/** @param {MapObject} queryValues @param {QuerySchema} [schema] */
function operationQuery(queryValues, schema) {
  const query = new URLSearchParams();
  const allowed = schema?.properties ?? {};
  for (const [key, supplied] of Object.entries(queryValues)) {
    if (!Object.hasOwn(allowed, key)) throw new ClientError('invalid_operation_query');
    if (supplied === null && !schema?.required?.includes(key) && nullable(allowed[key])) continue;
    for (const value of Array.isArray(supplied) ? supplied : [supplied]) {
      if (!scalar(value)) throw new ClientError('invalid_operation_query');
      query.append(key, String(value));
    }
  }
  return query.size ? '?' + query : '';
}

/** @param {Operation} operation @param {unknown} input */
function operationRequest(operation, input) {
  if (!record(input) || Object.keys(input).some((key) => !SECTIONS.includes(key)))
    throw new ClientError('invalid_operation_input');
  const pathValues = input.path ?? {};
  const queryValues = input.query ?? {};
  if (!record(pathValues) || !record(queryValues)) throw new ClientError('invalid_operation_input');
  const properties = /** @type {{query?:QuerySchema}} */ (operation.inputSchema.properties ?? {});
  if (Object.hasOwn(input, 'body') && !Object.hasOwn(properties, 'body'))
    throw new ClientError('invalid_operation_body');
  return {
    route: operationPath(operation, pathValues) + operationQuery(queryValues, properties.query),
    body: input.body,
  };
}

/** @param {string} output */
async function newOutput(output) {
  const target = localPath(output);
  const parent = localPath(await fs.realpath(path.dirname(target)));
  const resolved = path.join(parent, path.basename(target));
  try {
    await fs.lstat(resolved);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return resolved;
    throw error;
  }
  throw new ClientError('output_exists', 'user_action_required');
}

/** @param {import('node:http').IncomingMessage} response @param {string} target */
async function saveOutput(response, target) {
  const temporary = target + '.part-' + randomBytes(8).toString('hex');
  try {
    const mediaType =
      (response.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
    if (!DOWNLOAD_TYPES.has(mediaType) && !/^(audio|image)\/[a-z0-9.+-]+$/.test(mediaType)) {
      response.resume();
      throw new ClientError('unexpected_media_type');
    }
    await pipeline(response, createWriteStream(temporary, { flags: 'wx' }));
    const { size } = await fs.stat(temporary);
    const length = response.headers['content-length'];
    if (!size || (length !== undefined && Number(length) !== size))
      throw new ClientError('incomplete_output');
    await fs.copyFile(temporary, target, fs.constants.COPYFILE_EXCL).catch((error) => {
      if (error.code === 'EEXIST') throw new ClientError('output_exists', 'user_action_required');
      throw error;
    });
    return { output: target, bytes: size, mediaType };
  } finally {
    await fs.unlink(temporary).catch(() => {});
  }
}

/** @typedef {{confirm?:string,stream?:import('node:stream').Readable,length?:number}} Transfer */

/**
 * @param {Instance} instance
 * @param {string} route
 * @param {string} method
 * @param {unknown} body
 * @param {Transfer} transfer
 */
async function sendOperation(instance, route, method, body, transfer) {
  const bytes = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
  const response = await new Promise(
    /** @param {(message:import('node:http').IncomingMessage)=>void} resolve */
    (resolve, reject) => {
      const outbound = http.request(
        new URL('/api/agent/v1' + route, instance.origin),
        {
          method,
          agent: false,
          headers: {
            authorization: 'Bearer ' + instance.token,
            'x-ltts-client': 'agent-automation',
            'content-length': transfer.length ?? bytes?.length ?? 0,
            'content-type': transfer.stream ? 'application/octet-stream' : 'application/json',
            ...(transfer.confirm && { 'x-ltts-confirm-operation': transfer.confirm }),
          },
        },
        resolve,
      );
      outbound.once('error', (error) =>
        reject(error instanceof ClientError ? error : new ClientError('connection_failed')),
      );
      const timeout = route.startsWith('/actions/recovery_') ? 30 * 60_000 : 5 * 60_000;
      outbound.setTimeout(timeout, () => outbound.destroy(new ClientError('request_timeout')));
      if (transfer.stream) void pipeline(transfer.stream, outbound).catch(reject);
      else outbound.end(bytes);
    },
  );
  const status = response.statusCode ?? 500;
  if (status >= 200 && status < 300) return response;
  if (status < 400) {
    response.resume();
    throw new ClientError('redirect_refused');
  }
  const payload = /** @type {{error?:{code?:unknown}}} */ (
    await readJson(response, 32768).catch(() => ({}))
  );
  const code = payload.error?.code;
  const safe =
    typeof code === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(code)
      ? code
      : 'server_request_failed';
  const action =
    /^(engine_(not_installed|unavailable)|model_missing|ffmpeg_missing|insufficient_disk_space|export_queue_full)$/.test(
      safe,
    );
  throw new ClientError(
    status === 401 ? 'authentication_failed' : safe,
    action ? 'user_action_required' : 'error',
  );
}

/** @param {import('node:http').IncomingMessage} response */
async function readPlainText(response) {
  const decoder = new TextDecoder();
  let text = '',
    bytes = 0;
  for await (const chunk of response) {
    bytes += chunk.length;
    if (bytes > 2_000_000) throw new ClientError('invalid_response');
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/** @param {Instance} instance @param {unknown} data @param {typeof launch} launcher */
async function launchReader(instance, data, launcher) {
  if (
    !record(data) ||
    typeof data.ticket !== 'string' ||
    typeof data.requestId !== 'string' ||
    !ID.test(data.requestId)
  )
    throw new ClientError('invalid_response');
  const launched = await reader(instance, data.ticket, { launch: launcher });
  return { requestId: data.requestId, status: launched ? 'pending' : 'user_action_required' };
}

/** @param {Instance} instance @param {unknown} data @param {typeof launch} launcher */
async function launchNavigation(instance, data, launcher) {
  if (
    !record(data) ||
    typeof data.path !== 'string' ||
    !/^\/(?:library|explore|simple-tts|voices|studio|exports|write|help|settings(?:#[a-z-]+)?)$/.test(
      data.path,
    )
  )
    throw new ClientError('invalid_navigation_target');
  const address = loopback(instance.uiUrl, true) + data.path;
  const executables = {
    win32: [
      path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'rundll32.exe'),
      'url.dll,FileProtocolHandler',
    ],
    darwin: ['/usr/bin/open'],
  };
  const [executable, ...args] = executables[/** @type {'win32'|'darwin'} */ (process.platform)] ?? [
    '/usr/bin/xdg-open',
  ];
  const launched = !!executable && (await launcher(executable, [...args, address]));
  return { path: data.path, status: launched ? 'opening' : 'user_action_required' };
}

/** @param {Instance} instance @param {Operation} operation @param {unknown} input @param {LocalOptions} options */
export async function callOperation(instance, operation, input, options) {
  if (operation.access === 'confirm' && options.confirm !== operation.name)
    throw new ClientError('operation_confirmation_required', 'user_action_required');
  const upload = operation.transfer.startsWith('upload');
  const download = operation.transfer.endsWith('download');
  if (upload !== !!options.input || download !== !!options.output)
    throw new ClientError('file_transfer_arguments_required', 'user_action_required');
  const target = options.output && (await newOutput(options.output));
  const { route, body } = operationRequest(operation, input);
  const file = options.input ? await openUpload(options.input) : undefined;
  const warning = options.uploadWarning;
  if (file && warning) adviseLargeUpload(file.length, warning.bytes, warning.progress);
  const response = await sendOperation(instance, route, operation.method, body, {
    confirm: options.confirm,
    ...file,
  });
  if (target) return saveOutput(response, target);
  if (operation.transfer === 'text') return { text: await readPlainText(response) };
  if (response.statusCode === 204) {
    response.resume();
    return {};
  }
  const data = await readJson(response, OPERATION_JSON_LIMIT);
  return actionResult(instance, operation.name, data, options.launch ?? launch);
}

/** @param {Instance} instance @param {string} name @param {unknown} data @param {typeof launch} launcher */
function actionResult(instance, name, data, launcher) {
  if (name === 'reader_handoff') return launchReader(instance, data, launcher);
  if (name === 'navigation_open') return launchNavigation(instance, data, launcher);
  return data;
}

/** @param {Instance} instance @param {{positionals:string[],values:{'input-json'?:string,'input-file'?:string,output?:string,'confirm-operation'?:string}}} args @param {typeof launch} [launcher] @param {LocalOptions['uploadWarning']} [uploadWarning] */
export async function cliOperations(instance, args, launcher = launch, uploadWarning) {
  const operations = await operationCatalog(instance);
  if (args.positionals[0] === 'operations' && args.positionals.length === 1)
    return { status: 'success', code: 'operations', operations };
  const operation = operations.find((item) => item.name === args.positionals[1]);
  if (!operation || args.positionals.length !== 2) throw new ClientError('unknown_operation');
  let input;
  try {
    const supplied = args.values['input-json'] ?? '{}';
    input =
      supplied === '-' ? await readJson(process.stdin, OPERATION_JSON_LIMIT) : JSON.parse(supplied);
  } catch {
    throw new ClientError('invalid_operation_input');
  }
  const data = await callOperation(instance, operation, input, {
    input: args.values['input-file'],
    output: args.values.output,
    confirm: args.values['confirm-operation'],
    launch: launcher,
    uploadWarning,
  });
  return { status: 'success', code: 'operation_completed', data };
}
