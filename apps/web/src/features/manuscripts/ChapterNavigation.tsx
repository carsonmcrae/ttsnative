// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Navigate and arrange a manuscript’s ordered chapters.
 * Scope: The Writing Desk chapter list and the Composer outline.
 * Does NOT belong: Chapter persistence or text editing.
 */
import { GripVertical, Plus } from 'lucide-react';
import { useRef } from 'react';
import { IconButton } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { CHAPTER_LIMIT, type ManuscriptChapter } from './manuscriptData';
import { chapterMetrics } from './manuscriptMetrics';

interface Outline {
  onMove: (from: string, to: string) => void;
}

export function ChapterNavigation({
  chapters,
  activeId,
  busy,
  onSelect,
  onAdd,
  outline,
}: Readonly<{
  chapters: readonly ManuscriptChapter[];
  activeId: string;
  busy: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  outline: Outline | undefined;
}>) {
  const draggedId = useRef<string | null>(null);
  const canDrag = Boolean(outline && !busy && chapters.length > 1);

  return (
    <nav
      aria-label={outline ? 'Manuscript outline' : 'Chapters'}
      data-composer-outline={outline ? '' : undefined}
      className="min-w-0 self-start rounded-[var(--radius-lg)] border border-line bg-surface p-3"
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-2">
        <h2 className="text-sm font-semibold">{outline ? 'Outline' : 'Chapters'}</h2>
        <IconButton
          label="Add chapter"
          size="sm"
          icon={<Plus size={16} />}
          disabled={busy || chapters.length >= CHAPTER_LIMIT}
          onClick={onAdd}
        />
      </div>
      <ol className="flex flex-col gap-1">
        {chapters.map((chapter, index) => (
          <li
            key={chapter.id}
            draggable={canDrag}
            onDragStart={(event) => {
              draggedId.current = chapter.id;
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', chapter.title);
            }}
            onDragEnd={() => {
              draggedId.current = null;
            }}
            onDragOver={(event) => {
              if (canDrag && draggedId.current !== null) {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
              }
            }}
            onDrop={(event) => {
              if (!canDrag || draggedId.current === null) return;
              event.preventDefault();
              outline?.onMove(draggedId.current, chapter.id);
              draggedId.current = null;
            }}
          >
            <button
              type="button"
              aria-current={chapter.id === activeId ? 'true' : undefined}
              className={cn(
                'grid min-h-10 w-full grid-cols-[2ch_1fr] items-baseline gap-x-2 rounded-[var(--radius-md)] px-2 py-2 text-left text-sm',
                chapter.id === activeId ? 'bg-accent-soft text-accent-text' : 'hover:bg-surface-2',
                outline && 'grid-cols-[2ch_minmax(0,1fr)_auto]',
              )}
              onClick={() => onSelect(chapter.id)}
            >
              <span className="text-right text-xs tabular-nums opacity-75">{index + 1}</span>
              <span className="min-w-0 wrap-anywhere">
                {chapter.title.trim() || 'Untitled chapter'}
                {outline ? (
                  <small className="block text-xs text-muted">
                    {formatWords(chapterMetrics(chapter).words)}
                  </small>
                ) : null}
              </span>
              {canDrag ? (
                <GripVertical aria-hidden="true" size={15} className="cursor-grab self-center" />
              ) : null}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function formatWords(count: number) {
  return count.toLocaleString() + (count === 1 ? ' word' : ' words');
}
