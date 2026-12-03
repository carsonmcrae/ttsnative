// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Discover and use the named local TTSNative automation operations.
 * Scope: CLI arguments, local instance selection and machine-readable stdout.
 * Does NOT belong: MCP framing or API feature validation.
 */
import { parseArgs } from 'node:util';
import { ClientError, argumentsFor, connect, main } from './ttsnative.mjs';
import { cliOperations } from './operations.mjs';

/** @param {string[]} args @param {Parameters<typeof main>[1]} [hooks] */
export async function automation(args, hooks) {
  if (!['operations', 'call'].includes(args[0] ?? '')) return main(args, hooks);
  try {
    const parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        instance: { type: 'string' },
        'discovery-dir': { type: 'string' },
        'source-root': { type: 'string' },
        'input-json': { type: 'string' },
        'input-file': { type: 'string' },
        output: { type: 'string' },
        'confirm-operation': { type: 'string' },
      },
    });
    const selection = /** @type {const} */ (['instance', 'discovery-dir', 'source-root']).flatMap(
      (name) => {
        const value = parsed.values[name];
        return value === undefined ? [] : ['--' + name, value];
      },
    );
    const { descriptor, status } = await connect(argumentsFor(selection));
    return await cliOperations(descriptor, parsed, hooks?.launch, {
      bytes: status.maxUploadBytes,
      progress: hooks?.progress ?? ((event) => process.stderr.write(JSON.stringify(event) + '\n')),
    });
  } catch (failure) {
    if (failure instanceof ClientError) return { status: failure.status, code: failure.code };
    return { status: 'error', code: 'operation_failed' };
  }
}

if (import.meta.main) {
  const result = await automation(process.argv.slice(2));
  process.stdout.write(JSON.stringify(result) + '\n');
  process.exitCode = result.status === 'error' ? 1 : 0;
}
