// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: A document's bookmarks: jump back to a sentence, keep notes, export them.
 * Scope: Lists bookmarks in reading order with their section and sentence; choosing one jumps
 *   there; each note can be written or changed in a dialog; a bookmark can be removed; all notes
 *   can be saved as a Markdown file. Loading, empty and error states.
 * Does NOT belong: Adding bookmarks (useBookmarkToggle) or player coordination (ReaderPage).
 */
import {
  ArrowUpRight,
  Bookmark as BookmarkIcon,
  BookmarkX,
  FileDown,
  NotebookPen,
} from 'lucide-react';
import { useState } from 'react';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { describeError } from '@/api/client';
import { useBookmarks, useDeleteBookmark, useUpdateBookmark } from '@/api/readingQueries';
import { operationCallback } from '@/lib/operationSounds';
import type { Bookmark, SectionOut } from '@/api/types';
import { Button, IconButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Banner, Skeleton, StatusRegion } from '@/components/ui/Feedback';
import { Field, Textarea } from '@/components/ui/Field';
import { pluralize } from '@/lib/format';
import { downloadText, notesFilename, notesMarkdown } from './notes';

interface BookmarkListProps {
  documentId: string;
  title: string;
  sections: readonly SectionOut[];
  onJump: (bookmark: Bookmark) => void;
}

function NoteDialog({
  documentId,
  bookmark,
  onClose,
}: Readonly<{ documentId: string; bookmark: Bookmark; onClose: () => void }>) {
  const [note, setNote] = useState(bookmark.note);
  const update = useUpdateBookmark(documentId);
  return (
    <Dialog
      open
      onOpenChange={() => onClose()}
      title="Note"
      size="lg"
      description={bookmark.text}
      footer={
        <>
          <Button onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={update.isPending}
            onClick={() => update.mutate({ id: bookmark.id, note }, { onSuccess: onClose })}
          >
            Save note
          </Button>
        </>
      }
    >
      <Field label="Your note" hint="Saved with the document on this computer.">
        {({ id, describedBy }) => (
          <Textarea
            id={id}
            aria-describedby={describedBy}
            maxLength={2000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
      {update.isError ? (
        <Banner tone="error" className="mt-4">
          {describeError(update.error)}
        </Banner>
      ) : null}
    </Dialog>
  );
}

export function BookmarkList({ documentId, title, sections, onJump }: Readonly<BookmarkListProps>) {
  const bookmarks = useBookmarks(documentId);
  const remove = useDeleteBookmark(documentId);
  const [editing, setEditing] = useState<Bookmark | undefined>();
  if (bookmarks.isPending) {
    return (
      <StatusRegion label="Loading bookmarks">
        <Skeleton className="h-24" />
      </StatusRegion>
    );
  }
  if (bookmarks.isError) return <FailureBanner error={bookmarks.error} />;
  const list = bookmarks.data;
  if (list.length === 0) {
    return (
      <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-dashed border-line-strong p-3">
        <BookmarkIcon aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-accent-text" />
        <div className="grid gap-1">
          <p className="text-sm font-semibold">No bookmarks yet</p>
          <p className="text-[13px] leading-relaxed text-muted">
            Use the player’s bookmark button or press{' '}
            <kbd className="font-sans font-semibold">B</kbd> to save the sentence being read.
          </p>
        </div>
      </div>
    );
  }
  const sectionTitle = (index: number) => sections.find((s) => s.index === index)?.title;
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p className="text-xs font-semibold text-muted">{pluralize(list.length, 'bookmark')}</p>
        <Button
          size="sm"
          variant="secondary"
          icon={<FileDown size={14} />}
          onClick={() => downloadText(notesFilename(title), notesMarkdown(title, sections, list))}
        >
          Export notes
        </Button>
      </div>
      <ol className="flex min-w-0 flex-col gap-2">
        {list.map((bookmark) => (
          <li
            key={bookmark.id}
            className="min-w-0 rounded-[var(--radius-md)] border border-line bg-surface"
          >
            <button
              type="button"
              onClick={() => onJump(bookmark)}
              className="flex w-full items-start gap-2.5 rounded-t-[var(--radius-md)] p-3 text-left transition-colors hover:bg-surface-2 focus-visible:outline-offset-[-2px]"
            >
              <BookmarkIcon
                aria-hidden="true"
                size={15}
                className="mt-0.5 shrink-0 text-accent-text"
              />
              <span className="grid min-w-0 flex-1 gap-1">
                <span className="line-clamp-1 text-xs text-muted">
                  {sectionTitle(bookmark.sectionIndex)}
                </span>
                <span className="line-clamp-3 text-[13px] leading-snug wrap-anywhere">
                  {bookmark.text}
                </span>
              </span>
              <ArrowUpRight aria-hidden="true" size={14} className="mt-0.5 shrink-0 text-muted" />
            </button>
            {bookmark.note ? (
              <p className="mx-3 rounded-[var(--radius-sm)] border-l-2 border-accent bg-surface-2 px-2.5 py-2 text-[13px] leading-snug wrap-anywhere whitespace-pre-line text-muted">
                {bookmark.note}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-1 px-2 py-1.5">
              <IconButton
                size="sm"
                className="pointer-coarse:size-10"
                label={bookmark.note ? 'Edit note' : 'Add a note'}
                icon={<NotebookPen size={15} />}
                onClick={() => setEditing(bookmark)}
              />
              <IconButton
                size="sm"
                className="pointer-coarse:size-10"
                label="Remove bookmark"
                icon={<BookmarkX size={15} />}
                disabled={remove.isPending}
                data-interface-outcome=""
                onClick={() =>
                  remove.mutate(bookmark.id, {
                    onSuccess: operationCallback('deleted'),
                    onError: operationCallback('failed'),
                  })
                }
              />
            </div>
          </li>
        ))}
      </ol>
      {remove.isError ? <FailureBanner error={remove.error} /> : null}
      {editing ? (
        <NoteDialog
          key={editing.id}
          documentId={documentId}
          bookmark={editing}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
    </div>
  );
}
