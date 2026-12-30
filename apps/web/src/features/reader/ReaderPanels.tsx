// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The reader's side panel: the table of contents, the document's bookmarks and its sounds.
 * Scope: Three tabs (Contents only when the document has more than one section), shown in the
 *   desktop sidebar and in the Contents dialog on smaller screens.
 * Does NOT belong: The contents list (SectionNav), bookmarks (BookmarkList) or sound effects
 *   (SoundPanel).
 */
import * as Tabs from '@radix-ui/react-tabs';
import type { DocumentDetail } from '@/api/types';
import { cn } from '@/lib/cn';
import { BookmarkList } from '@/features/bookmarks/BookmarkList';
import { SoundPanel } from '@/features/sfx/SoundPanel';
import { SectionNav } from './SectionNav';
import { DocumentCommentsButton } from './useDocumentTools';

const TAB =
  'min-h-10 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-transparent px-1.5 py-1.5 text-xs font-semibold text-muted transition-colors hover:bg-surface hover:text-text ' +
  'data-[state=active]:border-accent/25 data-[state=active]:bg-accent-soft data-[state=active]:text-accent-text';

interface ReaderPanelsProps {
  doc: DocumentDetail;
  speaking: number | null;
  comments?: { count: number; open: () => void } | undefined;
  /** The section shown, and the sentence being read when the player holds this document. */
  viewedSection: number;
  activeIndex: number | null;
  onJump: (segmentIndex: number, sectionIndex: number) => void;
  className?: string;
}

export function ReaderPanels({
  doc,
  speaking,
  comments,
  viewedSection,
  activeIndex,
  onJump,
  className,
}: Readonly<ReaderPanelsProps>) {
  const multiSection = doc.sections.length > 1;
  return (
    <Tabs.Root
      defaultValue={multiSection ? 'contents' : 'bookmarks'}
      className={cn('flex min-w-0 flex-col gap-4', className)}
    >
      <Tabs.List
        aria-label="Contents, bookmarks and sounds"
        className="flex gap-1 rounded-[var(--radius-md)] border border-line bg-surface p-1"
      >
        {multiSection ? (
          <Tabs.Trigger value="contents" className={TAB}>
            Contents
          </Tabs.Trigger>
        ) : null}
        <Tabs.Trigger value="bookmarks" className={TAB}>
          Bookmarks
        </Tabs.Trigger>
        <Tabs.Trigger value="sounds" className={TAB}>
          Sounds
        </Tabs.Trigger>
      </Tabs.List>
      {multiSection ? (
        <Tabs.Content value="contents">
          <SectionNav
            sections={doc.sections}
            viewed={viewedSection}
            speaking={speaking}
            onSelect={(section) => onJump(section.startSegment, section.index)}
          />
        </Tabs.Content>
      ) : null}
      <Tabs.Content value="bookmarks">
        <BookmarkList
          documentId={doc.id}
          title={doc.title}
          sections={doc.sections}
          onJump={(bookmark) => onJump(bookmark.segmentIndex, bookmark.sectionIndex)}
        />
      </Tabs.Content>
      <Tabs.Content value="sounds">
        <SoundPanel
          documentId={doc.id}
          sections={doc.sections}
          viewedSection={viewedSection}
          activeIndex={activeIndex}
          onJump={onJump}
        />
      </Tabs.Content>
      {comments ? (
        <DocumentCommentsButton count={comments.count} onOpen={comments.open} />
      ) : (
        <p className="px-2 text-xs text-muted">
          Edit text, comments and document exports are available on the computer running TTSNative.
        </p>
      )}
    </Tabs.Root>
  );
}
