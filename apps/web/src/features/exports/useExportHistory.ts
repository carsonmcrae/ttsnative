// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Fetch a searchable page of stopped and finished exports.
 * Scope: Local paging, retaining pagination while a page loads, and refreshing
 *   when a job starts or finishes while the live queue is polled.
 * Does NOT belong: Starting jobs or displaying the export history.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { exportKeys } from '@/api/exportQueries';
import type { components } from '@/api/schema.gen';

const PAGE_SIZE = 10;
type History = components['schemas']['ExportHistoryOut'];

export function useExportHistory(activeIds: string) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const q = search.trim();
  const history = useQuery({
    queryKey: [...exportKeys.all, 'history', q, page, activeIds],
    queryFn: ({ signal }) =>
      api<History>('/api/exports/history', {
        query: { q, offset: page * PAGE_SIZE, limit: PAGE_SIZE },
        signal,
      }),
    placeholderData: (previous, request) => (request?.queryKey[2] === q ? previous : undefined),
  });

  const total = history.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const loading = history.isPending || history.isPlaceholderData;
  const current = Math.min(page, pages - 1);
  if (history.isSuccess && !history.isPlaceholderData && current !== page) setPage(current);

  const updateSearch = (value: string) => {
    setSearch(value);
    setPage(0);
  };
  return {
    items: history.isPlaceholderData ? [] : (history.data?.items ?? []),
    error: history.error,
    loading,
    search,
    query: q,
    updateSearch,
    total,
    pages,
    current,
    setPage,
  };
}
