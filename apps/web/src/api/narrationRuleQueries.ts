// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Load and replace a book's narration rules, and prepare audio for a proposed rule.
 * Scope: Book-scoped query state, concurrency errors, and the cached preview clip URL.
 * Does NOT belong: Presenting rules or playing their previews.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, prepareAudio } from './client';
import type { NarrationRulePreview, NarrationRulesOut, NarrationRulesUpdate } from './types';

const path = (documentId: string) => `/api/documents/${documentId}/narration-rules`;
const key = (documentId: string) => ['documents', documentId, 'narration-rules'] as const;

export function useNarrationRules(documentId: string) {
  return useQuery({
    queryKey: key(documentId),
    queryFn: ({ signal }) => api<NarrationRulesOut>(path(documentId), { signal }),
  });
}

export function useSaveNarrationRules(
  documentId: string,
  onChanged: () => void,
  onConflict: (latestRevision: string) => void,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (update: NarrationRulesUpdate) =>
      api<NarrationRulesOut>(path(documentId), { method: 'PUT', json: update }),
    onSuccess: async (rules) => {
      await client.cancelQueries({ queryKey: key(documentId) });
      client.setQueryData(key(documentId), rules);
      onChanged();
    },
    onError: async (error) => {
      if (!(error instanceof ApiError) || error.code !== 'narration_rules_changed') return;
      await client.invalidateQueries({ queryKey: key(documentId) });
      const refreshed = client.getQueryState<NarrationRulesOut>(key(documentId));
      if (refreshed?.status === 'success' && refreshed.data) onConflict(refreshed.data.revision);
    },
  });
}

export function prepareNarrationRule(
  documentId: string,
  preview: NarrationRulePreview,
  signal: AbortSignal,
) {
  return prepareAudio(`${path(documentId)}/preview`, { method: 'POST', json: preview, signal });
}
