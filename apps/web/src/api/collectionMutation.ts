// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Refresh related lists after changing a server-side collection.
 * Scope: Cache invalidation and feedback for destructive collection changes.
 * Does NOT belong: Picking which collections or API endpoints a feature uses.
 */
import { useMutation, useQueryClient, type QueryFilters } from '@tanstack/react-query';
import { announceOperation, operationCallback } from '@/lib/operationSounds';

export function useCollectionMutation<Input, Result>(
  run: (input: Input) => Promise<Result>,
  refresh: readonly QueryFilters[],
  deletion: boolean,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      if (deletion) announceOperation('deleted');
      for (const filter of refresh) void client.invalidateQueries(filter);
    },
    ...(deletion && { onError: operationCallback('failed') }),
  });
}
