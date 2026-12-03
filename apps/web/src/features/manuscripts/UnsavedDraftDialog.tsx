// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep unsaved manuscript work safe when the writer navigates.
 * Scope: In-app confirmation and the browser’s own reload or close protection.
 * Does NOT belong: Draft persistence or deciding when a revision is dirty.
 */
import { useBeforeUnload, useBlocker } from 'react-router';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { closeOnly, Dialog } from '@/components/ui/Dialog';
import { Banner } from '@/components/ui/Feedback';
import { reportError } from '@/lib/errorReports';

export function UnsavedDraftDialog({
  dirty,
  saving,
  saveAndLeave,
  error,
  conflict,
}: Readonly<{
  dirty: boolean;
  saving: boolean;
  saveAndLeave: (proceed: () => void) => void;
  error: unknown;
  conflict: boolean;
}>) {
  const blocker = useBlocker(dirty);
  useBeforeUnload((event) => {
    if (!dirty) return;
    event.preventDefault();
  });
  if (blocker.state !== 'blocked') return null;
  return (
    <Dialog
      open
      onOpenChange={closeOnly(() => {
        if (!saving) blocker.reset();
      })}
      title="Leave with unsaved changes?"
      description="Save this draft before leaving, keep editing, or return later to the last saved draft."
      footer={
        <>
          <Button disabled={saving} onClick={blocker.reset}>
            Keep editing
          </Button>
          <Button disabled={saving} onClick={blocker.proceed}>
            Leave without saving
          </Button>
          <Button variant="primary" loading={saving} onClick={() => saveAndLeave(blocker.proceed)}>
            Save and leave
          </Button>
        </>
      }
    >
      {error ? (
        <Banner tone="error" report={conflict ? false : reportError(error, 'mutation')}>
          {describeError(error)}
        </Banner>
      ) : null}
    </Dialog>
  );
}
