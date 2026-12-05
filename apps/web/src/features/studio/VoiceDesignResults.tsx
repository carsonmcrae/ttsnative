// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Audition and select the generated synthetic voices.
 * Scope: Radio selection, one private sample at a time, and which options have been saved.
 * Does NOT belong: Generation, naming, or saving the voice.
 */
import { Play, Square } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import type { DesignCandidate } from '@/api/voiceDesignerQueries';
import { Button } from '@/components/ui/Button';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { Badge } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { useClipPlayer } from './useClipPlayer';

export function VoiceDesignResults({
  candidates,
  saved,
  selected,
  onSelect,
  disabled,
}: Readonly<{
  candidates: DesignCandidate[];
  saved: Record<string, string>;
  selected: string | null;
  onSelect: (id: string) => void;
  disabled: boolean;
}>) {
  const group = useId();
  const heading = useRef<HTMLLegendElement>(null);
  const player = useClipPlayer();
  useEffect(() => heading.current?.focus(), []);
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend ref={heading} tabIndex={-1} className="mb-2 font-semibold tracking-tight">
        Compare and choose a voice
      </legend>
      <p className="mb-1 text-sm text-muted">Each voice reads the same audition passage.</p>
      {candidates.map((candidate, index) => {
        const label = `Voice ${index + 1}`;
        const checked = selected === candidate.id;
        const playing = player.playing === candidate.previewUrl;
        const savedName = saved[candidate.id];
        return (
          <div
            key={candidate.id}
            className={cn(
              'rounded-[var(--radius-lg)] border px-3 py-2.5',
              checked ? 'border-accent bg-accent-soft/40' : 'border-line bg-surface-2',
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1.5">
                <input
                  type="radio"
                  name={group}
                  checked={checked}
                  onChange={() => onSelect(candidate.id)}
                  className="size-4 shrink-0 accent-[var(--color-accent)]"
                />
                <span className="font-medium whitespace-nowrap">{label}</span>
                {savedName ? (
                  <Badge tone="success" className="min-w-0">
                    <span className="truncate" title={savedName}>
                      Saved as {savedName}
                    </span>
                  </Badge>
                ) : null}
              </label>
              <Button
                variant="ghost"
                size="sm"
                icon={
                  playing ? (
                    <Square size={13} fill="currentColor" />
                  ) : (
                    <Play size={13} fill="currentColor" />
                  )
                }
                type="button"
                aria-label={`${playing ? 'Stop' : 'Play'} ${label.toLowerCase()}`}
                onClick={() => player.toggle(candidate.previewUrl)}
              >
                {playing ? 'Stop' : 'Play'}
              </Button>
            </div>
            {player.failed === candidate.previewUrl ? (
              <div role="alert" className="mt-1 text-sm text-danger">
                <p>Couldn’t play this sample. Try playing it again.</p>
                <ErrorReference />
              </div>
            ) : null}
          </div>
        );
      })}
    </fieldset>
  );
}
