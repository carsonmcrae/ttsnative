// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the PDF parser boundary in the compiled Android manifest of every phone edition.
 * Scope: Parse the service attributes emitted by aapt2 dump xmltree and reject broad storage access.
 * Does NOT belong: Signing the APK or testing PdfRenderer on a device.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** @param {string} tree */
export function verifyPdfService(tree) {
  if (/android\.permission\.(?:MANAGE|READ|WRITE)_EXTERNAL_STORAGE\b/.test(tree))
    throw new Error('The picker must not request broad file access.');
  // Only inspect attributes belonging to the PDF component. Permissions of sibling activities
  // and services cannot establish the renderer's isolation.
  const services = tree
    .split(/^\s*E: /m)
    .filter(
      (entry) =>
        entry.startsWith('service ') && entry.includes('"com.ttsnative.reader.PdfTextService"'),
    );
  const [service] = services;
  if (
    !service ||
    services.length !== 1 ||
    !/android:isolatedProcess\(0x[\da-f]+\)=true\b/i.test(service) ||
    !/android:exported\(0x[\da-f]+\)=false\b/i.test(service)
  )
    throw new Error('The compiled PDF service must be private and isolated.');
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  verifyPdfService(readFileSync(process.argv[2] ?? '', 'utf8'));
