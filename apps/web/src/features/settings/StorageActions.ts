// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Send confirmed requests from Storage to each item's owning API.
 * Scope: Cache, export files, documents, imported audio, downloaded books and local backup ZIPs.
 * Does NOT belong: Filesystem paths or deciding whether a request is authorized.
 */
import { api } from '@/api/client';
import type { CleanupResult, StorageCategory, StorageItem } from '@/api/types';
import { formatBytes } from '@/lib/format';

export const storageUrl = '/api/system/storage';
export const archiveUrl = '/api/recovery/archives';

export type StorageAction =
  | { kind: 'limit'; limitMb: number | null }
  | { kind: 'clear' }
  | { kind: 'item'; category: StorageCategory; item: StorageItem }
  | { kind: 'document' | 'media' | 'backup'; id: string; name: string }
  | { kind: 'books' };

const removals = {
  document: {
    url: '/api/documents/',
    title: 'Delete this document?',
    effect: 'Its source, edits, comments and reading progress will be removed from your library.',
    confirmLabel: 'Delete document',
    success: 'Document deleted.',
  },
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
        description:
          'Downloaded originals can be downloaded again. Books already in your library stay there.',
        confirmLabel: 'Remove downloads',
      };
    default: {
      const { title, effect, confirmLabel } = removals[action.kind];
      return { title, description: `${action.name}. ${effect}`, confirmLabel };
    }
  }
}
