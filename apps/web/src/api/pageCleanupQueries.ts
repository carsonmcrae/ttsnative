// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Fetch and save a document's narration cleanup preferences.
 * Scope: Per-book page cleanup data and refreshing the reader after a save.
 * Does NOT belong: Detecting page edges or rendering reading settings.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cleanupKey, refreshSpokenCounts } from './cleanupQueries';
import { api } from './client';
import { keys } from './queries';
import type { components } from './schema.gen';
import { stylesKey } from './stylingQueries';
import type { DocumentStyles } from './types';

export type PageCleanupSettings = components['schemas']['PageCleanupOut'];
type PageCleanupUpdate = components['schemas']['PageCleanupUpdate'];

const path = (id: string) => `/api/documents/${id}/page-cleanup`;
const key = (id: string) => ['documents', id, 'page-cleanup'] as const;

export function usePageCleanup(id: string) {
  return useQuery({
    queryKey: key(id),
    queryFn: ({ signal }) => api<PageCleanupSettings>(path(id), { signal }),
  });
}

export function useSavePageCleanup(
  id: string,
  onChanged: (styles: DocumentStyles | undefined) => void,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: PageCleanupUpdate) =>
      api<PageCleanupSettings>(path(id), { method: 'PUT', json: change }),
    onSuccess: async (settings) => {
      const settingsKey = key(id);
      const stylingKey = stylesKey(id);
      await Promise.all([
        client.cancelQueries({ queryKey: settingsKey }),
        client.cancelQueries({ queryKey: stylingKey }),
      ]);
      client.setQueryData(settingsKey, settings);
      void client.invalidateQueries({ queryKey: cleanupKey(id) });
      void client.invalidateQueries({ queryKey: keys.ignoredText(id) });
      refreshSpokenCounts(client, id);
      await client.invalidateQueries({ queryKey: stylingKey });
      onChanged(client.getQueryData<DocumentStyles>(stylingKey));
    },
  });
}
