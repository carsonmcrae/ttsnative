// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the Mac preview's build and staging safeguards on every platform.
 * Scope: Reject other architectures, credentialed builds, stale runtime trees and escaping links.
 * Does NOT belong: Launching an app or validating a release signature.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { copyRuntime, previewOnly } from './mac-build.mjs';

test('the Mac preview cannot cross-build, use a release key or enable test hooks', () => {
  previewOnly('darwin', 'arm64', {});
  assert.throws(() => previewOnly('darwin', 'x64', {}), /Apple Silicon/);
  assert.throws(() => previewOnly('win32', 'arm64', {}), /Apple Silicon/);
  for (const name of [
    'APPLE_ID',
    'TAURI_SIGNING_PRIVATE_KEY',
    'TTSNATIVE_TEST_HOOKS',
    'TAURI_CONFIG',
    'TTSNATIVE_TAURI_CONFIG',
  ]) {
    assert.throws(
      () => previewOnly('darwin', 'arm64', { [name]: '1' }),
      /without external signing/,
    );
  }
});

test('the staged runtime is standalone and cannot merge with a stale build', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'mac-preview-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'runtime');
  const target = path.join(root, 'Test App.app', 'Contents', 'Resources', 'runtime');
  mkdirSync(source);
  writeFileSync(path.join(source, 'python3.12'), 'from the build');
  if (process.platform !== 'win32') symlinkSync('python3.12', path.join(source, 'python'));
  copyRuntime(source, target);
  writeFileSync(path.join(source, 'python3.12'), 'new build');
  assert.equal(
    readFileSync(path.join(target, process.platform === 'win32' ? 'python3.12' : 'python'), 'utf8'),
    'from the build',
  );
  assert.throws(() => copyRuntime(source, target), /fresh/);
  const outside = path.join(root, 'outside');
  mkdirSync(outside);
  symlinkSync(outside, path.join(source, 'external'), 'junction');
  assert.throws(() => copyRuntime(source, path.join(root, 'other')), /outside/);
});
