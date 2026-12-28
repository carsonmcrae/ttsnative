// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify APK checks distinguish a private parser from an exposed one.
 * Scope: Compiled manifest attributes, unrelated components and storage permissions.
 * Does NOT belong: Executing the PDF renderer.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyPdfService } from './check-pdf-service.mjs';

test('only the PDF service can satisfy the isolation check', () => {
  const service = [
    '  E: service (line=7)',
    '    A: android:name(0x01010003)="com.ttsnative.reader.PdfTextService"',
    '    A: android:exported(0x01010010)=false',
    '    A: android:isolatedProcess(0x0101036a)=true',
  ].join('\n');
  const other = service.replace('PdfTextService', 'OtherService');
  verifyPdfService(service + '\n' + other);
  for (const bad of [
    other,
    service.replace('false', 'true'),
    service.replace('true', 'false') + '\n' + other,
  ]) {
    assert.throws(() => verifyPdfService(bad), /private and isolated/);
  }
  assert.throws(
    () => verifyPdfService('android.permission.READ_EXTERNAL_STORAGE\n' + service),
    /broad file/,
  );
});
