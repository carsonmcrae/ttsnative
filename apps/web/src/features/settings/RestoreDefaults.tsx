// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Restore device appearance and shared playback settings together.
 * Scope: Explicit confirmation, local appearance after successful server save, and result feedback.
 * Does NOT belong: Wiping any app data or changing networking, integrations or custom entries.
 */
import { useState } from 'react';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { usePlaybackPreferences } from './PreferenceSections';

export function RestoreDefaults({
  restoreAppearance,
}: Readonly<{ restoreAppearance: () => void }>) {
  const [open, setOpen] = useState(false);
  const { save, restore } = usePlaybackPreferences();

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        onClick={() => {
          save.reset();
          setOpen(true);
        }}
      >
        Restore defaults…
      </Button>
      {save.isSuccess ? (
        <StatusRegion>Appearance and playback defaults restored.</StatusRegion>
      ) : null}
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          if (!save.isPending) setOpen(next);
        }}
        title="Restore app and reading defaults?"
        description={
          <>
            <p>
              Restore appearance on this device and playback preferences shared across your devices.
              Your library, models, custom entries, included books, connections and pairings stay in
              place.
            </p>
            {save.isError ? <Banner tone="error">{describeError(save.error)}</Banner> : null}
          </>
        }
        confirmLabel="Restore defaults"
        destructive={false}
        busy={save.isPending}
        onConfirm={() =>
          void restore(() => {
            restoreAppearance();
            setOpen(false);
          })
        }
      />
    </div>
  );
}
