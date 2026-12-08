// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: One document in the library with its metadata, progress and actions.
 * Scope: Cover (or a type icon), title, author, source language, type, file type, size, sections and estimated
 *   listening time, reading progress, tags, a favorite star, a menu (move, collections, details,
 *   delete), a checkbox while selecting, and dragging the card onto a folder in the rail.
 * Does NOT belong: The dialogs the menu opens (OrganizeDialogs.tsx) or data fetching beyond the
 *   favorite toggle.
 */
import { BookText, FileText, FileType2, Globe, Hash, MoreHorizontal, Star } from 'lucide-react';
import type { DragEvent } from 'react';
import { memo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useUpdateShelf } from '@/api/libraryQueries';
import type { BundledWork, DocumentSummary } from '@/api/types';
import { IconButton } from '@/components/ui/Button';
import { Badge, ProgressBar } from '@/components/ui/Feedback';
import { Popover } from '@/components/ui/Menu';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { cn } from '@/lib/cn';
import { fileTypeLabel, formatBytes, formatDuration, pluralize } from '@/lib/format';
import type { BookDownloadAction } from './BookDownloadDialog';
import { MarkdownReviewDialog } from './MarkdownReviewDialog';
import type { OrganizeAction } from './OrganizeDialogs';
import { bookFileFacts } from './bookFiles';
import { DOCUMENT_DRAG_TYPE } from './views';
import { typeLabel } from './vocabulary';

const ICONS = {
  pdf: FileType2,
  epub: BookText,
  fb2: BookText,
  mobi: BookText,
  md: Hash,
  html: Globe,
} as const;
const SHOWN_TAGS = 3;
type DownloadAction = { kind: BookDownloadAction; work: BundledWork };
export type DocumentAction = OrganizeAction | DownloadAction;
const LANGUAGE_NAMES = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });

function sourceLanguage(language?: string | null): string | null {
  if (!language) return null;
  try {
    return LANGUAGE_NAMES.of(language) ?? language;
  } catch {
    // Some books use labels that are not standard language tags.
    return language;
  }
}

export function documentFacts(doc: DocumentSummary): string[] {
  return [
    fileTypeLabel(doc.fileType),
    doc.bundledWorkId
      ? `${formatBytes(doc.retainedSourceBytes ?? 0)} retained original`
      : formatBytes(doc.sizeBytes),
    doc.pageCount ? pluralize(doc.pageCount, 'page') : pluralize(doc.sectionCount, 'section'),
    doc.estimatedSeconds < 60
      ? '< 1 min listen'
      : `~${formatDuration(doc.estimatedSeconds)} listen`,
  ];
}

export function DocumentCover({
  doc,
  className,
}: Readonly<{
  doc: Pick<DocumentSummary, 'id' | 'fileType' | 'hasCover'>;
  className?: string;
}>) {
  const Icon = ICONS[doc.fileType as keyof typeof ICONS] ?? FileText;
  const frame = cn(
    'h-[4.25rem] w-12 shrink-0 rounded-[var(--radius-sm)] sm:h-20 sm:w-14',
    className,
  );
  if (doc.hasCover) {
    return (
      <img
        src={`/api/documents/${doc.id}/cover`}
        alt=""
        loading="lazy"
        className={cn(frame, 'object-cover shadow-soft')}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={cn(
        frame,
        'grid place-items-center border border-accent/20 bg-accent-soft/70 text-accent-text',
      )}
    >
      <Icon size={21} />
    </div>
  );
}

const menuItem =
  'flex min-h-9 items-center rounded-[var(--radius-sm)] px-2.5 text-left text-sm hover:bg-surface-2';

function CardMenu({
  canDelete,
  doc,
  downloadAction,
  onAction,
}: Readonly<{
  canDelete: boolean;
  doc: DocumentSummary;
  downloadAction: DownloadAction | undefined;
  onAction: (action: DocumentAction) => void;
}>) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeMenu = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  const here = onThisComputer();
  const editableMarkdown = doc.fileType === 'md' && here;
  const items: { action: DocumentAction; label: string; danger?: boolean }[] = [
    { action: 'move', label: 'Move to folder…' },
    { action: 'collect', label: 'Collections…' },
    { action: 'edit', label: 'Edit details…' },
  ];
  if (here && downloadAction) {
    items.push({
      action: downloadAction,
      label: downloadAction.kind === 'remove-download' ? 'Remove download…' : 'Download again…',
    });
  }
  if (canDelete) {
    items.push({
      action: 'delete',
      label: doc.bundledWorkId ? 'Remove from library…' : 'Delete…',
      danger: true,
    });
  }
  return (
    <>
      <Popover
        label={`Options for ${doc.title}`}
        side="bottom"
        align="end"
        open={open}
        onOpenChange={setOpen}
        trigger={
          <IconButton
            ref={trigger}
            label={`Options for ${doc.title}`}
            icon={<MoreHorizontal size={16} />}
            size="sm"
            className="relative z-10 max-sm:size-11"
          />
        }
      >
        <div className="flex min-w-44 flex-col">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              className={cn(menuItem, item.danger && 'text-danger')}
              onClick={() => {
                closeMenu();
                onAction(item.action);
              }}
            >
              {item.label}
            </button>
          ))}
          {editableMarkdown ? (
            <button
              type="button"
              className={menuItem}
              onClick={() => {
                closeMenu();
                setEditing(true);
              }}
            >
              Edit Markdown source…
            </button>
          ) : null}
        </div>
      </Popover>
      {editing ? (
        <MarkdownReviewDialog source={{ document: doc }} close={() => setEditing(false)} />
      ) : null}
    </>
  );
}

export const DocumentCard = memo(function DocumentCard({
  canDelete,
  doc,
  work,
  canRedownload = false,
  activity,
  activityLabel,
  selectable = false,
  selected = false,
  onSelectChange,
  onAction,
}: Readonly<{
  canDelete: boolean;
  doc: DocumentSummary;
  work?: BundledWork | undefined;
  canRedownload?: boolean;
  activity: string;
  activityLabel: string;
  selectable?: boolean;
  selected?: boolean;
  onSelectChange?: ((selected: boolean) => void) | undefined;
  onAction: (action: DocumentAction, doc: DocumentSummary) => void;
}>) {
  const shelf = useUpdateShelf();
  const percent = doc.progress?.percent ?? 0;
  const favorite = doc.shelf.favorite;
  const documentType = doc.shelf.documentType ? typeLabel(doc.shelf.documentType) : null;
  const downloadAction: DownloadAction | undefined =
    work && (work.downloaded || canRedownload)
      ? { kind: work.downloaded ? 'remove-download' : 'download-again', work }
      : undefined;
  const byline = [doc.author, documentType, sourceLanguage(doc.language)]
    .filter(Boolean)
    .join(' · ');
  const dragStart = (event: DragEvent<HTMLLIElement>) => {
    event.dataTransfer.setData(DOCUMENT_DRAG_TYPE, doc.id);
    event.dataTransfer.effectAllowed = 'move';
  };

  return (
    <li
      draggable
      onDragStart={dragStart}
      className={cn(
        'relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] grid-rows-[1fr_auto] gap-x-2 gap-y-3 rounded-[var(--radius-lg)] border bg-surface p-3 shadow-soft transition-[border-color,box-shadow] sm:p-4',
        selected ? 'border-accent' : 'border-line hover:border-line-strong hover:shadow-raised',
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <div className="relative shrink-0">
          <DocumentCover doc={doc} />
          {selectable ? (
            <label className="absolute top-0 left-0 z-10 grid size-11 cursor-pointer place-items-center rounded-[var(--radius-sm)] bg-surface shadow-soft">
              <input
                type="checkbox"
                aria-label={`Select ${doc.title}`}
                checked={selected}
                onChange={(event) => onSelectChange?.(event.target.checked)}
                className="size-5 cursor-pointer accent-[var(--accent)]"
              />
            </label>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-[15px] leading-snug font-semibold wrap-anywhere">
            <Link
              to={`/read/${doc.id}`}
              className="after:absolute after:inset-0 after:rounded-[var(--radius-lg)] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
            >
              {doc.title}
            </Link>
          </h3>
          {byline ? <p className="mt-1 text-sm wrap-anywhere text-muted">{byline}</p> : null}
          <p className="mt-1 text-[13px] leading-snug wrap-anywhere text-muted">
            {documentFacts(doc).join(' · ')}
          </p>
          {work ? (
            <p className="mt-1 text-[13px] leading-snug wrap-anywhere text-muted">
              {bookFileFacts(work).join(' · ')}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end">
        <IconButton
          label={favorite ? `Remove ${doc.title} from favorites` : `Add ${doc.title} to favorites`}
          icon={<Star size={16} className={cn(favorite && 'fill-current')} />}
          size="sm"
          active={favorite}
          className="relative z-10 max-sm:size-11"
          onClick={() => shelf.mutate({ documentId: doc.id, favorite: !favorite })}
        />
        <CardMenu
          canDelete={canDelete}
          doc={doc}
          downloadAction={downloadAction}
          onAction={(action) => onAction(action, doc)}
        />
      </div>
      <div className="col-span-full min-w-0 space-y-2.5 border-t border-line pt-2.5">
        {doc.shelf.tags.length ? (
          <p className="flex min-w-0 flex-wrap gap-1.5" aria-label="Tags">
            {doc.shelf.tags.slice(0, SHOWN_TAGS).map((tag) => (
              <Badge key={tag} className="max-w-full wrap-anywhere whitespace-normal">
                {tag}
              </Badge>
            ))}
            {doc.shelf.tags.length > SHOWN_TAGS ? (
              <Badge>+{doc.shelf.tags.length - SHOWN_TAGS}</Badge>
            ) : null}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {doc.progress ? (
            <div className="flex min-w-24 flex-[1_1_7rem] items-center gap-2">
              <ProgressBar value={percent / 100} label={`${percent}% listened`} />
              <span className="text-xs text-muted tabular-nums">{Math.round(percent)}%</span>
            </div>
          ) : (
            <Badge>New</Badge>
          )}
          <time dateTime={activity} className="ml-auto text-xs text-muted">
            {activityLabel}
          </time>
        </div>
      </div>
    </li>
  );
});
