// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep unsaved manuscript work safe when the writer navigates.
 * Scope: In-app confirmation and the browser’s own reload or close protection.
 * Does NOT belong: Draft persistence or deciding when a revision is dirty.
 */
import { useBeforeUnload, useBlocker } from 'react-router';
import { closeOnly, ConfirmDialog } from '@/components/ui/Dialog';

export function UnsavedDraftDialog({ dirty }: Readonly<{ dirty: boolean }>) {
  const blocker = useBlocker(dirty);
  useBeforeUnload((event) => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = '';
  });
  if (blocker.state !== 'blocked') return null;
  return (
    <ConfirmDialog
      open
      onOpenChange={closeOnly(blocker.reset)}
      title="Leave with unsaved changes?"
      description="Keep editing to save your changes, or leave and return to the last saved draft."
      cancelLabel="Keep editing"
      confirmLabel="Leave without saving"
      onConfirm={blocker.proceed}
    />
  );
}
