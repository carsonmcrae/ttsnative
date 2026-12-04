// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Display the sound-effects playback failure consistently.
 * Scope: The message and diagnostic reference shared by the mixer and sound panel.
 * Does NOT belong: Playback state or error classification.
 */
import { ErrorReference } from '@/components/ui/ErrorReference';
import { reportError } from '@/lib/errorReports';
import type { SfxState } from './session';

export function SfxPlaybackNotice({
  notice,
}: Readonly<{ notice: NonNullable<SfxState['notice']> }>) {
  return (
    <div role="alert" className="text-[13px] font-medium text-danger">
      <p>{notice.message}</p>
      <ErrorReference report={reportError(notice, 'runtime', 'sfx_playback_failed')} />
    </div>
  );
}
