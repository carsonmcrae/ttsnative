// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Compare takes for the current player sentence without selecting text.
 * Scope: Pause narration, load the saved choice and invalidate only that sentence after saving.
 * Does NOT belong: Candidate synthesis or document editing.
 */
import { useState } from 'react';
import { useDocumentStyles } from '@/api/stylingQueries';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { RetryFailure } from '@/components/ui/RecoverableError';
import { TakePicker } from '@/features/reader/TakePicker';
import { usePlayer } from './PlayerProvider';

interface Target {
  documentId: string;
  index: number;
  voiceId: string;
}

function Choices({
  documentId,
  index,
  voiceId,
  onChanged,
}: Readonly<Target & { onChanged: () => void }>) {
  const styles = useDocumentStyles(documentId);
  if (styles.isPending) return <p role="status">Loading sentence…</p>;
  if (styles.isError)
    return <RetryFailure error={styles.error} retry={() => void styles.refetch()} />;
  return (
    <TakePicker
      documentId={documentId}
      index={index}
      voiceId={voiceId}
      currentTake={styles.data.segments.find((segment) => segment.index === index)?.take ?? null}
      onChanged={onChanged}
    />
  );
}

export function SentenceTakes(target: Readonly<Target>) {
  const { controller } = usePlayer();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          controller.pause();
          setOpen(true);
        }}
      >
        Try another take
      </Button>
      <Dialog
        title={`Sentence ${target.index + 1} · Compare takes`}
        open={open}
        onOpenChange={setOpen}
      >
        <Choices
          {...target}
          onChanged={() => {
            void controller.refreshAudio([target.index]);
            setOpen(false);
          }}
        />
      </Dialog>
    </>
  );
}
