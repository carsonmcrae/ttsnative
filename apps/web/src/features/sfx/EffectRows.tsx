// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: One sound effect as a row in the Sounds panel: its sentence, sound, placement and actions.
 * Scope: `SuggestionRow` (preview, accept, dismiss, replace) and `EffectRow` (preview, on or off,
 *   edit, replace, remove) share one card: the sentence as a button that jumps to it, the sound's
 *   name, where it falls in the sentence, who placed it, and a warning when the sentence's text
 *   changed since. Also the small labels the panel and dialogs reuse.
 * Does NOT belong: Fetching, playing or deciding anything (SoundPanel, session.ts).
 */
import {
  ArrowUpRight,
  Check,
  Pencil,
  Play,
  Repeat,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { SfxEffect } from '@/api/types';
import { IconButton } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';

/** Where in its sentence an effect sounds, in plain words. */
export function placementLabel(effect: SfxEffect): string {
  let where = 'Near the end';
  if (effect.position <= 0) where = 'At the start';
  else if (effect.position >= 1) where = 'At the end';
  else if (effect.position < 0.35) where = 'Early on';
  else if (effect.position < 0.65) where = 'Halfway';
  const delay = effect.offsetMs / 1000;
  if (delay > 0) where += ` (+${delay.toFixed(1)} s)`;
  else if (delay < 0) where += ` (−${Math.abs(delay).toFixed(1)} s)`;
  if (effect.untilSegment !== null && effect.untilSegment !== undefined) {
    const count = effect.untilSegment - effect.segmentIndex + 1;
    where += ` · lasts ${count} sentence${count === 1 ? '' : 's'}`;
  }
  return where;
}

const OWNER_LABELS: Record<SfxEffect['origin'], string> = {
  suggested: 'Suggested',
  manual: 'Added by you',
  preset: 'From the reading experience',
};

export function ownerLabel(effect: SfxEffect): string {
  return OWNER_LABELS[effect.origin];
}

interface CardProps {
  effect: SfxEffect;
  soundName: string;
  previewing: boolean;
  onJump: () => void;
  onPreview: () => void;
  actions: ReactNode;
  muted?: boolean;
}

function EffectCard({
  effect,
  soundName,
  previewing,
  onJump,
  onPreview,
  actions,
  muted = false,
}: Readonly<CardProps>) {
  return (
    <li
      className="min-w-0 rounded-[var(--radius-md)] border border-line bg-surface"
      data-effect-id={effect.id}
    >
      <div className="grid gap-1.5 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-semibold wrap-anywhere">{soundName}</span>
          <Badge tone={effect.origin === 'suggested' ? 'neutral' : 'accent'}>
            {ownerLabel(effect)}
          </Badge>
        </div>
        <span className="text-xs text-muted">{placementLabel(effect)}</span>
        <button
          type="button"
          onClick={onJump}
          className="flex min-w-0 items-start gap-2 rounded-[var(--radius-sm)] bg-surface-2 px-2.5 py-2 text-left text-[13px] leading-snug transition-colors hover:bg-surface-3"
        >
          <span className={cn('line-clamp-2 min-w-0 flex-1 wrap-anywhere', muted && 'text-muted')}>
            {effect.text}
          </span>
          <ArrowUpRight aria-hidden="true" size={14} className="mt-0.5 shrink-0 text-muted" />
        </button>
        {effect.stale ? (
          <p className="text-xs leading-snug font-medium text-warning">
            The text here changed, so this effect isn’t played.
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1 border-t border-line px-2 py-1.5 pointer-coarse:[&>button]:size-10">
        <IconButton
          size="sm"
          label={previewing ? `Stop the preview of ${soundName}` : `Preview ${soundName}`}
          icon={previewing ? <Square size={14} fill="currentColor" /> : <Play size={15} />}
          active={previewing}
          onClick={onPreview}
        />
        {actions}
      </div>
    </li>
  );
}

interface SuggestionRowProps extends Omit<CardProps, 'actions' | 'muted'> {
  busy: boolean;
  onAccept: () => void;
  onDismiss: () => void;
  onReplace: () => void;
}

export function SuggestionRow({
  busy,
  onAccept,
  onDismiss,
  onReplace,
  ...card
}: Readonly<SuggestionRowProps>) {
  return (
    <EffectCard
      {...card}
      actions={
        <>
          <IconButton
            size="sm"
            label={`Replace the sound for “${card.effect.text}”`}
            icon={<Repeat size={15} />}
            disabled={busy}
            onClick={onReplace}
          />
          <IconButton
            size="sm"
            label={`Dismiss the suggestion for “${card.effect.text}”`}
            icon={<X size={15} />}
            disabled={busy}
            onClick={onDismiss}
          />
          <IconButton
            size="sm"
            variant="primary"
            label={`Accept the suggestion for “${card.effect.text}”`}
            icon={<Check size={15} />}
            disabled={busy}
            onClick={onAccept}
          />
        </>
      }
    />
  );
}

interface EffectRowProps extends Omit<CardProps, 'actions' | 'muted'> {
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onReplace: () => void;
  onRemove: () => void;
}

export function EffectRow({
  busy,
  onToggle,
  onEdit,
  onReplace,
  onRemove,
  ...card
}: Readonly<EffectRowProps>) {
  const { effect } = card;
  return (
    <EffectCard
      {...card}
      muted={!effect.enabled}
      actions={
        <>
          <IconButton
            size="sm"
            label={
              effect.enabled
                ? `Turn off “${card.soundName}” here`
                : `Turn on “${card.soundName}” here`
            }
            icon={effect.enabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            active={effect.enabled}
            disabled={busy}
            onClick={onToggle}
          />
          <IconButton
            size="sm"
            label={`Adjust “${card.soundName}”`}
            icon={<Pencil size={15} />}
            disabled={busy}
            onClick={onEdit}
          />
          <IconButton
            size="sm"
            label={`Replace “${card.soundName}”`}
            icon={<Repeat size={15} />}
            disabled={busy}
            onClick={onReplace}
          />
          <IconButton
            size="sm"
            label={`Remove “${card.soundName}”`}
            icon={<Trash2 size={15} />}
            disabled={busy}
            onClick={onRemove}
          />
        </>
      }
    />
  );
}
