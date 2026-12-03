// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Switch between two workspaces over the same manuscript and chapter editor.
 * Scope: Workspace layout, active chapter, shared edits and navigation away from the draft.
 * Does NOT belong: Persisting drafts, audio playback or backup generation.
 */
import { useState } from 'react';
import { describeError } from '@/api/client';
import { Banner } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { ChapterFields } from './ChapterFields';
import { useEditableChapter } from './ChapterInsertion';
import { ChapterNavigation } from './ChapterNavigation';
import { ComposerDetails } from './ComposerDetails';
import { type Manuscript, type ManuscriptChapter } from './manuscriptData';
import { CrashRecovery, DraftRecovery } from './ManuscriptDraftCommands';
import type { ChapterSelection } from './manuscriptFind';
import { ManuscriptFindDialog } from './ManuscriptFindDialog';
import { ManuscriptMetadata } from './ManuscriptMetadata';
import { ManuscriptWorkspaceHeader, type WorkspaceLayout } from './ManuscriptWorkspaceHeader';
import { UnsavedDraftDialog } from './UnsavedDraftDialog';
import { useManuscriptDraft } from './useManuscriptDraft';

export default function ManuscriptEditor({ initial }: Readonly<{ initial: Manuscript }>) {
  const editor = useManuscriptDraft(initial);
  const { busy, dirty, draft, setDraft, conflict, save, read, exporting } = editor;
  const [activeId, setActiveId] = useState(initial.chapters[0]!.id);
  const [layout, setLayout] = useState<WorkspaceLayout>({
    expanded: false,
    focus: false,
    outline: true,
    details: true,
  });
  const { expanded, focus, outline, details } = layout;
  const [findOpen, setFindOpen] = useState(false);
  const [match, setMatch] = useState<{ id: string; selection: ChapterSelection } | null>(null);
  const index = Math.max(
    0,
    draft.chapters.findIndex(({ id }) => id === activeId),
  );
  const chapter = draft.chapters[index]!;
  useEditableChapter(initial.id, chapter, busy, setDraft);
  const error = [save.error, read.error, exporting.error].find(Boolean);
  const outlineVisible = !expanded || (!focus && outline);
  const detailsVisible = expanded && !focus && details;
  const replaceChapters = (chapters: ManuscriptChapter[]) => setDraft({ ...draft, chapters });
  const editChapter = (change: Partial<Pick<ManuscriptChapter, 'title' | 'text'>>) =>
    replaceChapters(
      draft.chapters.map((entry) => (entry.id === chapter.id ? { ...entry, ...change } : entry)),
    );

  const addChapter = () => {
    const id = crypto.randomUUID().replaceAll('-', '');
    replaceChapters([
      ...draft.chapters,
      { id, title: 'Chapter ' + (draft.chapters.length + 1), text: '' },
    ]);
    setActiveId(id);
  };
  const moveChapter = (from: string, to: string) => {
    const previous = draft.chapters.findIndex(({ id }) => id === from);
    const target = draft.chapters.findIndex(({ id }) => id === to);
    if (previous === target) return;
    const ordered = [...draft.chapters];
    const [moved] = ordered.splice(previous, 1);
    ordered.splice(target, 0, moved!);
    replaceChapters(ordered);
  };
  const removeChapter = () => {
    const remaining = draft.chapters.filter(({ id }) => id !== chapter.id);
    replaceChapters(remaining);
    setActiveId(remaining[Math.min(index, remaining.length - 1)]!.id);
  };

  return (
    <div
      className={cn(
        'mx-auto flex w-full flex-col px-4 sm:px-8',
        expanded ? 'max-w-[109rem] gap-4 py-5' : 'max-w-6xl gap-6 py-8',
      )}
      data-book-composer={expanded ? '' : undefined}
      data-composer-focus={focus ? '' : undefined}
    >
      <ManuscriptWorkspaceHeader
        layout={layout}
        chapter={chapter}
        editor={editor}
        onLayoutChange={setLayout}
        onFind={() => setFindOpen(true)}
      />
      <CrashRecovery editor={editor} />
      {conflict ? <DraftRecovery editor={editor} /> : null}
      {error && !conflict ? <Banner tone="error">{describeError(error)}</Banner> : null}
      {!expanded ? (
        <ManuscriptMetadata
          draft={draft}
          disabled={editor.editsPaused}
          onChange={setDraft}
          className="rounded-[var(--radius-lg)] border border-line bg-surface p-4 sm:grid-cols-2 sm:p-5"
        />
      ) : null}
      <div
        className={cn(
          'grid gap-4',
          outlineVisible && 'lg:grid-cols-[minmax(11rem,15rem)_minmax(0,1fr)]',
          focus && 'mx-auto w-full max-w-5xl',
        )}
      >
        <div hidden={!outlineVisible} className="min-w-0">
          <ChapterNavigation
            chapters={draft.chapters}
            activeId={chapter.id}
            busy={busy}
            onSelect={(id) => {
              setMatch(null);
              setActiveId(id);
            }}
            onAdd={addChapter}
            outline={expanded ? { onMove: moveChapter } : undefined}
          />
        </div>
        <div
          className={cn(
            'grid min-w-0 items-start gap-4',
            detailsVisible && 'xl:grid-cols-[minmax(0,1fr)_minmax(12rem,14rem)]',
          )}
        >
          <ChapterFields
            key={chapter.id}
            chapter={chapter}
            index={index}
            chapterCount={draft.chapters.length}
            busy={busy}
            editsPaused={editor.editsPaused}
            selection={match?.id === chapter.id ? match.selection : undefined}
            onEdit={editChapter}
            onMove={(direction) => moveChapter(chapter.id, draft.chapters[index + direction]!.id)}
            onRemove={removeChapter}
          />
          {detailsVisible ? (
            <ComposerDetails chapter={chapter}>
              <ManuscriptMetadata
                draft={draft}
                disabled={editor.editsPaused}
                onChange={setDraft}
                className=""
              />
            </ComposerDetails>
          ) : null}
        </div>
      </div>
      {findOpen ? (
        <ManuscriptFindDialog
          chapters={draft.chapters}
          activeId={chapter.id}
          disabled={busy}
          onClose={() => setFindOpen(false)}
          onOpenMatch={(id, selection) => {
            setActiveId(id);
            setMatch({ id, selection });
          }}
          onReplace={replaceChapters}
        />
      ) : null}
      <UnsavedDraftDialog
        dirty={dirty}
        saving={save.isPending}
        saveAndLeave={(proceed) => save.mutate(draft, { onSuccess: proceed })}
        error={save.error}
        conflict={conflict}
      />
    </div>
  );
}
