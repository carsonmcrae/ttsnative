// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Confirm closing an active reader and explain progress-saving failures.
 * Scope: Dock close button, confirmation, and return to Library from the closed reader route.
 * Does NOT belong: Saving reading progress or unloading the playback controller.
 */
import { useMutation } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { IconButton } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Banner } from '@/components/ui/Feedback';
import { usePlayer } from './PlayerProvider';

export function ClosePlayer({ documentId }: Readonly<{ documentId: string }>) {
  const { closeDocument } = usePlayer();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const currentPath = useRef(pathname);
  useLayoutEffect(() => {
    currentPath.current = pathname;
  }, [pathname]);

  const close = useMutation({
    mutationFn: closeDocument,
    onSuccess: (closed) => {
      setOpen(false);
      if (
        closed &&
        matchPath('/read/:documentId', currentPath.current)?.params.documentId === documentId
      )
        void navigate('/library');
    },
  });

  return (
    <>
      <IconButton
        ref={trigger}
        label="Close reader"
        size="sm"
        icon={<X size={18} aria-hidden="true" />}
        className="absolute top-0 right-0 size-6 focus-visible:-outline-offset-2 pointer-coarse:w-9"
        onClick={() => {
          close.reset();
          setOpen(true);
        }}
      />
      <ConfirmDialog
        open={open}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus({ preventScroll: true });
        }}
        onOpenChange={(next) => {
          if (!close.isPending) setOpen(next);
        }}
        title="Close reader?"
        description={
          <div className="grid gap-3">
            <p>Closing stops playback and saves your current reading position for next time.</p>
            {close.isError ? (
              <Banner tone="error" title="Couldn’t save your reading position">
                {describeError(close.error)}
              </Banner>
            ) : null}
          </div>
        }
        confirmLabel="Save and close"
        destructive={false}
        busy={close.isPending}
        onConfirm={() => close.mutate()}
      />
    </>
  );
}
