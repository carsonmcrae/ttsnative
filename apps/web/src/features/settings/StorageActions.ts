// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Send confirmed requests from Storage to each item's owning API.
 * Scope: Cache, export files, documents, imported audio, downloaded books and local backup ZIPs.
 * Does NOT belong: Filesystem paths or deciding whether a request is authorized.
 */
import { api } from '@/api/client';
import type { CleanupResult, StorageCategory, StorageItem } from '@/api/types';
import { allBookDownloadsWarning } from '@/features/library/bookFiles';
import { DATABASE_SPACE_REUSE, PERSONALIZATION_REMOVED } from '@/features/library/libraryRemoval';
import { formatBytes } from '@/lib/format';

export const storageUrl = '/api/system/storage';
export const archiveUrl = '/api/recovery/archives';

export type StorageAction =
  | { kind: 'limit'; limitMb: number | null }
  | { kind: 'clear' }
  | { kind: 'item'; category: StorageCategory; item: StorageItem }
  | { kind: 'document'; item: StorageItem }
  | { kind: 'media' | 'backup'; id: string; name: string }
  | { kind: 'books'; bytes: number };

const removals = {
  media: {
    url: '/api/media/',
    title: 'Remove this audio import?',
    effect:
      'The app-managed copy and its document assignments will be removed. The original upload stays on your device.',
    confirmLabel: 'Remove audio',
    success: 'Audio import removed.',
  },
  backup: {
    url: archiveUrl + '/',
    title: 'Delete this portable backup?',
    effect:
      'The app-managed ZIP will be deleted. Downloaded copies and your current library stay in place.',
    confirmLabel: 'Delete backup',
    success: 'Portable backup deleted.',
  },
} as const;

export async function runStorageAction(action: StorageAction): Promise<CleanupResult | string> {
  switch (action.kind) {
    case 'clear':
      return api<CleanupResult>('/api/system/cache/clear', { method: 'POST' });
    case 'limit':
      return api<CleanupResult>(storageUrl + '/cache-limit', {
        method: 'PUT',
        json: { limitMb: action.limitMb },
      });
    case 'item':
      return api<CleanupResult>(storageUrl + '/cleanup', {
        method: 'POST',
        json: { category: action.category, itemId: action.item.id },
      });
    case 'books':
      await api('/api/library/works/downloads', { method: 'DELETE' });
      return 'Included book downloads removed.';
    case 'document':
      await api(`/api/documents/${action.item.id}`, {
        method: 'DELETE',
        query: { removeDownload: action.item.bundledWorkId ? true : undefined },
      });
      return action.item.bundledWorkId ? 'Book removed from your library.' : 'Document deleted.';
    default: {
      const removal = removals[action.kind];
      await api(removal.url + action.id, { method: 'DELETE' });
      return removal.success;
    }
  }
}

export function storageConfirmation(action: StorageAction) {
  switch (action.kind) {
    case 'clear':
      return {
        title: 'Clear the audio cache?',
        description:
          'Generated narration will be regenerated as you listen. Documents, voices and completed exports stay in your library.',
        confirmLabel: 'Clear cache',
      };
    case 'limit':
      return {
        title: 'Reduce the audio cache?',
        description:
          'The oldest unused clips will be removed to fit the new limit. Active audio stays available until it finishes.',
        confirmLabel: 'Apply limit',
      };
    case 'item':
      return {
        title: 'Remove this file?',
        description: `${action.item.name} (${formatBytes(action.item.bytes)}) will be deleted from managed storage.`,
        confirmLabel: 'Remove file',
      };
    case 'books':
      return {
        title: 'Remove included book downloads?',
        description: allBookDownloadsWarning(action.bytes),
        confirmLabel: 'Remove downloads',
      };
    case 'document': {
      const { name, bytes, bundledWorkId } = action.item;
      const source = bundledWorkId
        ? 'retained EPUB, reading text, progress and cached download'
        : 'retained source, reading text and progress';
      return {
        title: bundledWorkId ? 'Remove this book from your library?' : 'Delete this document?',
        description: `“${name}” and its ${source} will be removed. The retained original uses ${formatBytes(bytes)}. ${PERSONALIZATION_REMOVED} ${DATABASE_SPACE_REUSE}${bundledWorkId ? ' You can add the book again from Explore.' : ''}`,
        confirmLabel: bundledWorkId ? 'Remove from library' : 'Delete document',
      };
    }
    default: {
      const { title, effect, confirmLabel } = removals[action.kind];
      return { title, description: `${action.name}. ${effect}`, confirmLabel };
    }
  }
}
