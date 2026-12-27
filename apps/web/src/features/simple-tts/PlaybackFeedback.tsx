// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Explain voice availability and offer retries in Simple TTS.
 * Scope: Voice catalog, draft playback and voice preview errors.
 * Does NOT belong: Keeping the private draft or playing audio.
 */
import { Link } from 'react-router';
import type { useVoices } from '@/api/queries';
import { Button } from '@/components/ui/Button';
import { Banner } from '@/components/ui/Feedback';
import { RecoverableError } from '@/components/ui/RecoverableError';
import type { PlayerState } from '@/features/player/controller';
import { playbackReport } from '@/features/player/controllerDependencies';
import type { PreviewState } from '@/features/voices/useVoicePreview';
import { reportError } from '@/lib/errorReports';
export function PlaybackProblem({
  state,
  preview,
  play,
  previewVoice,
}: Readonly<{
  state: PlayerState;
  preview: PreviewState;
  play: () => void;
  previewVoice: () => void;
}>) {
  const audioError = state.error ?? preview.error;
  return audioError ? (
    <RecoverableError
      title="Couldn’t play audio"
      report={playbackReport(audioError)}
      action={
        <Button size="sm" onClick={state.error ? play : previewVoice}>
          Retry
        </Button>
      }
    >
      {audioError.message}
    </RecoverableError>
  ) : null;
}

export function VoiceAvailability({
  catalog,
  available,
}: Readonly<{ catalog: ReturnType<typeof useVoices>; available: boolean }>) {
  return (
    <>
      {' '}
      {catalog.isError ? (
        <RecoverableError title="Couldn’t load voices" report={reportError(catalog.error, 'query')}>
          <Button size="sm" onClick={() => void catalog.refetch()}>
            Retry
          </Button>
        </RecoverableError>
      ) : null}
      {catalog.isSuccess && !available ? (
        <Banner title="No voices are ready to read">
          <Link to="/settings#engines" className="font-medium text-accent underline">
            Open Engines &amp; models
          </Link>
        </Banner>
      ) : null}
    </>
  );
}

export function PassageTake({
  engineId,
  state,
  take,
  onRetake,
}: Readonly<{
  engineId: string | undefined;
  state: PlayerState;
  take: number | undefined;
  onRetake: () => void;
}>) {
  return state.document && engineId === 'chatterbox' ? (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" disabled={state.status === 'loading'} onClick={onRetake}>
        Try another take
      </Button>
      <span className="text-xs text-muted" role="status">
        Passage {state.segmentIndex + 1} · Take {(take ?? 0) + 1} · Playback only. Save as WAV
        renders the text again.
      </span>
    </div>
  ) : null;
}
