// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Explain the cost of processing a large file while allowing the import.
 * Scope: Shared advisory copy and a default threshold for local file pickers.
 * Does NOT belong: Format validation, disk checks or upload errors.
 */
import { formatBytes } from '@/lib/format';
import { Banner } from './Feedback';

export function LargeFileWarning({
  bytes,
  threshold = 25 * 1024 * 1024,
}: Readonly<{ bytes: number | undefined; threshold?: number }>) {
  if (bytes === undefined || bytes <= threshold) return null;
  return (
    <Banner tone="warning" title="Large file">
      This file is {formatBytes(bytes)}. Processing may take longer and use more disk space or
      memory.
    </Banner>
  );
}
