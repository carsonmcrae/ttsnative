// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Edit the active chapter in either manuscript workspace.
 * Scope: Chapter text and title, and accessible ordering and removal controls.
 * Does NOT belong: Selecting the active chapter or persisting its contents.
 */
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog } from '@/components/ui/Dialog';
import { Field, Input } from '@/components/ui/Field';
import { ChapterTextField } from './ChapterTextField';
import { TITLE_LIMIT, type ManuscriptChapter } from './manuscriptData';
import type { ChapterSelection } from './manuscriptFind';

export function ChapterFields({
  chapter,
  index,
  chapterCount,
  busy,
  editsPaused,
  selection,
  onEdit,
  onMove,
  onRemove,
}: Readonly<{
  chapter: ManuscriptChapter;
  index: number;
  chapterCount: number;
  busy: boolean;
  editsPaused: boolean;
  selection: ChapterSelection | undefined;
  onEdit: (change: Partial<Pick<ManuscriptChapter, 'title' | 'text'>>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}>) {
  const [removing, setRemoving] = useState(false);
  const titleError = chapter.title.trim() ? undefined : 'Enter a chapter title.';
  return (
    <section
      aria-label="Chapter editor"
      data-chapter-fields
      className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-4 sm:p-5"
    >
      <div data-chapter-heading className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Chapter {index + 1}</h2>
        <div className="flex items-center gap-1">
          <IconButton
            label="Move chapter up"
            icon={<ArrowUp size={16} />}
            disabled={busy || index === 0}
            onClick={() => onMove(-1)}
          />
          <IconButton
            label="Move chapter down"
            icon={<ArrowDown size={16} />}
            disabled={busy || index === chapterCount - 1}
            onClick={() => onMove(1)}
          />
          <IconButton
            label="Remove chapter"
            icon={<Trash2 size={16} />}
            disabled={busy || chapterCount === 1}
            onClick={() => setRemoving(true)}
          />
        </div>
      </div>
      <Field label="Chapter title" error={titleError} className="chapter-title-field">
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            maxLength={TITLE_LIMIT}
            value={chapter.title}
            disabled={editsPaused}
            onChange={(event) => onEdit({ title: event.target.value })}
          />
        )}
      </Field>
      <ChapterTextField
        key={chapter.id}
        value={chapter.text}
        disabled={editsPaused}
        selection={selection}
        onChange={(text) => onEdit({ text })}
      />
      <ConfirmDialog
        open={removing}
        onOpenChange={closeOnly(() => setRemoving(false))}
        title="Remove this chapter?"
        description="The chapter and its text will be removed from the draft when you save."
        confirmLabel="Remove chapter"
        onConfirm={onRemove}
      />
    </section>
  );
}
