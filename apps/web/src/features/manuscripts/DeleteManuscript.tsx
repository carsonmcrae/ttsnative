// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Confirm the permanent removal of a working manuscript.
 * Scope: Revision-aware removal from the Writing Desk and refreshing its recovery views.
 * Does NOT belong: Removing external archives or Library reading copies.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { protectionKey } from '@/api/manuscriptProtection';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { manuscriptKey, manuscriptKeys, type ManuscriptSummary } from './manuscriptData';

export function DeleteManuscript({
  item,
  onClose,
}: Readonly<{ item: ManuscriptSummary; onClose: () => void }>) {
  const cache = useQueryClient();
  const remove = useMutation({
    mutationFn: () =>
      api<void>(`/api/manuscripts/${item.id}`, {
        method: 'DELETE',
        query: { expected_revision: item.revision },
      }),
    onSuccess: () => {
      cache.removeQueries({ queryKey: manuscriptKey(item.id) });
      cache.setQueryData<ManuscriptSummary[]>(manuscriptKeys, (current) =>
        current?.filter(({ id }) => id !== item.id),
      );
      void cache.invalidateQueries({ queryKey: manuscriptKeys });
      void cache.invalidateQueries({ queryKey: protectionKey });
      onClose();
    },
  });
  return (
    <ConfirmDialog
      open
      title={`Delete “${item.title}”?`}
      description={
        <>
          <p>
            This permanently removes the manuscript and its version history from Writing Desk.
            Existing Library reading copies, exports, and external backups stay in place.
          </p>
          {remove.error ? <FailureBanner error={remove.error} /> : null}
        </>
      }
      confirmLabel="Delete manuscript"
      busy={remove.isPending}
      onConfirm={() => remove.mutate()}
      onOpenChange={(open) => {
        if (!open && !remove.isPending) onClose();
      }}
    />
  );
}
