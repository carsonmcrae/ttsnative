// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Read imported audio and assignments for the mixer and reader.
 * Scope: Query host media and resolve section overrides for a loaded document.
 * Does NOT belong: Mutations and audio rendering.
 */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';

import type { Assignment, ImportedMedia, MediaKind } from '@/api/types';
export type { Assignment, ImportedMedia, MediaKind, MediaOptions } from '@/api/types';

export const libraryKey = ['imported-media'] as const;
export const arrangementKey = (id: string | undefined) => ['media-assignments', id] as const;
export const arrangementUrl = (id: string) => `/api/documents/${id}/media`;
export const audioUrl = (item: ImportedMedia, documentId?: string) =>
  `${documentId ? arrangementUrl(documentId) : '/api/media'}/${item.id}/audio?v=${item.revision}`;

export function useImportedMedia(enabled = true) {
  return useQuery({
    queryKey: libraryKey,
    queryFn: () => api<ImportedMedia[]>('/api/media'),
    enabled,
  });
}

export function useAssignedMedia(documentId: string | undefined, sectionIndex: number | undefined) {
  const query = useQuery({
    queryKey: arrangementKey(documentId),
    queryFn: () => api<Assignment[]>(arrangementUrl(documentId!)),
    enabled: Boolean(documentId),
  });
  const assignments = Array.isArray(query.data) ? query.data : [];
  const resolve = (kind: MediaKind) =>
    assignments.find((row) => row.media.kind === kind && row.sectionIndex === sectionIndex) ??
    assignments.find((row) => row.media.kind === kind && row.sectionIndex === null);
  const music = resolve('music');
  const effect = resolve('effect');
  return {
    assignments,
    music: music?.media,
    effect: effect?.media,
    musicScope: music?.sectionIndex,
    effectScope: effect?.sectionIndex,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
  };
}
