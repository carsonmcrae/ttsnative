// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep the viewed section's ignored text and narration read models current after a save.
 * Scope: Section-scoped retrieval, mutations, and refreshes of audio-affecting reader data.
 * Does NOT belong: Selecting and rendering ignored text.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cleanupKey, refreshSpokenCounts } from './cleanupQueries';
import { ApiError, api } from './client';
import { keys } from './queries';
import { stylesKey } from './stylingQueries';
import type { DocumentStyles, IgnoredTextOut, IgnoredTextUpdate } from './types';

const path = (id: string) => `/api/documents/${id}/ignored-text`;
const ignoredKey = (id: string, section: number) => [...keys.ignoredText(id), section] as const;

export function useIgnoredText(id: string, sectionIndex: number) {
  return useQuery({
    queryKey: ignoredKey(id, sectionIndex),
    queryFn: ({ signal }) => api<IgnoredTextOut>(path(id), { query: { sectionIndex }, signal }),
  });
}

export function useSaveIgnoredText(
  id: string,
  onChanged: (styles: DocumentStyles | undefined, indexes: readonly number[]) => void,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: IgnoredTextUpdate) =>
      api<IgnoredTextOut>(path(id), { method: 'PUT', json: change }),
    onSuccess: async (result, { sectionIndex, ranges }) => {
      const queryKey = ignoredKey(id, sectionIndex);
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, result);
      void client.invalidateQueries({ queryKey: cleanupKey(id) });
      refreshSpokenCounts(client, id);
      const stylingKey = stylesKey(id);
      await client.invalidateQueries({ queryKey: stylingKey });
      onChanged(
        client.getQueryData<DocumentStyles>(stylingKey),
        ranges.map(({ index }) => index),
      );
    },
    onError: async (error, { sectionIndex }) => {
      if (!(error instanceof ApiError) || error.code !== 'stale_ignore_selection') return;
      await Promise.all([
        client.invalidateQueries({ queryKey: ignoredKey(id, sectionIndex) }),
        client.invalidateQueries({ queryKey: keys.section(id, sectionIndex) }),
      ]);
    },
  });
}
