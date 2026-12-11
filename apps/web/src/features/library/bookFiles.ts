// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Name the EPUB files supplied or downloaded outside the library database.
 * Scope: Book file-size labels and the warning shown before clearing cached downloads.
 * Does NOT belong: Removing books or making download requests.
 */
import type { BundledWork } from '@/api/types';
import { formatBytes } from '@/lib/format';

export function bookFileFacts(work: BundledWork): string[] {
  const fileSize = formatBytes(work.fileBytes);
  return [
    ...(work.downloadRequired ? [`${fileSize} to download`] : []),
    ...(work.bundled ? [`${fileSize} installation EPUB`] : []),
    ...(work.downloaded ? [`${formatBytes(work.downloadedBytes)} cached EPUB`] : []),
  ];
}

export function allBookDownloadsWarning(bytes: number): string {
  return `Remove ${formatBytes(bytes)} of cached EPUB files. Library copies, retained originals and reading data stay in place. Download again from My library or Explore.`;
}
