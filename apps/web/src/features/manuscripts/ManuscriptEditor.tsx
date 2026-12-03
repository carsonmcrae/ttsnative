// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Write and arrange chapters, then read or download the saved manuscript.
 * Scope: Editable metadata and text, chapter navigation, local change review and confirmation.
 * Does NOT belong: Repository persistence, rendering a reading copy, or local model inference.
 */
import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, History, Plus, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { describeError } from '@/api/client';
import { Button, buttonClasses, IconButton } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { useEditableChapter } from './ChapterInsertion';
import { ChapterTextField } from './ChapterTextField';
import {
  CHAPTER_LIMIT,
  manuscriptDate,
  TITLE_LIMIT,
  validManuscript,
  type Manuscript,
  type ManuscriptChapter,
} from './manuscriptData';
import { ManuscriptDownload } from './ManuscriptDownload';
import { ManuscriptHistory } from './ManuscriptHistory';
import { UnsavedDraftDialog } from './UnsavedDraftDialog';
import { useManuscriptDraft } from './useManuscriptDraft';

type Editor = ReturnType<typeof useManuscriptDraft>;

function draftStatus(editor: Editor, valid: boolean) {
  const { autosave, conflict, dirty, save } = editor;
  if (save.isPending) return 'Saving draft…';
  if (!dirty) return 'Draft saved.';
  return autosave && valid && !save.isError && !conflict
    ? 'Unsaved changes · autosave pending'
    : 'Unsaved changes';
}

function DraftCommands({ editor }: Readonly<{ editor: Editor }>) {
  const [history, setHistory] = useState(false);
  const { autosave, busy, conflict, dirty, draft, exporting, read, save, saved, restore } = editor;
  const valid = validManuscript(draft);
  const hasText = draft.chapters.some(({ text }) => text.trim());
  const needsSave = busy || dirty;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          icon={<Save size={16} />}
          loading={save.isPending}
          disabled={busy || !dirty || !valid || conflict}
          onClick={() => save.mutate(draft)}
        >
          Save draft
        </Button>
        <Button
          icon={<BookOpen size={16} />}
          loading={read.isPending}
          disabled={needsSave || !hasText}
          onClick={() => read.mutate()}
        >
          Open reading copy
        </Button>
        <ManuscriptDownload
          disabled={needsSave}
          loading={exporting.isPending}
          onDownload={exporting.mutate}
        />
        <Button icon={<History size={16} />} disabled={busy} onClick={() => setHistory(true)}>
          Version history
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        <StatusRegion>{draftStatus(editor, valid)}</StatusRegion>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={autosave}
            onChange={(event) => editor.setAutosave(event.currentTarget.checked)}
            className="accent-accent"
          />
          <span>Autosave</span>
        </label>
      </div>
      {history ? (
        <ManuscriptHistory
          current={saved}
          canRestore={!dirty && !conflict}
          onClose={() => setHistory(false)}
          onRestore={restore.mutateAsync}
        />
      ) : null}
    </div>
  );
}

function CrashRecovery({ editor }: Readonly<{ editor: Editor }>) {
  const [confirm, setConfirm] = useState(false);
  const { recovery } = editor;
  if (recovery) {
    return (
      <>
        <Banner tone="warning" title="Unsaved draft available">
          <p>This browser kept edits from {manuscriptDate(recovery.updated)}.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => editor.recover(recovery)} disabled={editor.dirty || editor.busy}>
              Recover edits
            </Button>
            <Button onClick={() => setConfirm(true)}>Discard recovery copy</Button>
          </div>
        </Banner>
        <ConfirmDialog
          open={confirm}
          onOpenChange={closeOnly(() => setConfirm(false))}
          title="Discard this recovery copy?"
          description="The saved manuscript will stay available."
          confirmLabel="Discard recovery copy"
          onConfirm={() => {
            setConfirm(false);
            editor.discardRecovery(recovery.key);
          }}
        />
      </>
    );
  }
  if (editor.bufferFailed) {
    return (
      <Banner tone="warning">
        Browser storage is unavailable for recovery. Save your draft to keep these edits.
      </Banner>
    );
  }
  return editor.recoveryActive ? (
    <Banner tone="info">Recovered unsaved edits. Review the draft before saving.</Banner>
  ) : null;
}

function DraftRecovery({ editor }: Readonly<{ editor: Editor }>) {
  const [confirm, setConfirm] = useState(false);
  const { busy, copy, draft, reload } = editor;
  return (
    <>
      <Banner tone="warning" title="This manuscript changed in another window">
        <p>Your edits are still here. Copy your draft before loading the latest saved revision.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button loading={copy.isPending} disabled={busy} onClick={() => copy.mutate(draft)}>
            Copy unsaved draft
          </Button>
          <Button loading={reload.isPending} disabled={busy} onClick={() => setConfirm(true)}>
            Reload saved draft
          </Button>
        </div>
        {copy.isSuccess ? <p className="mt-2">Draft copied.</p> : null}
      </Banner>
      {copy.isError ? (
        <Banner tone="error">
          Couldn’t copy the draft. You can select and copy your text from each chapter.
        </Banner>
      ) : null}
      {reload.isError ? <Banner tone="error">{describeError(reload.error)}</Banner> : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={closeOnly(() => setConfirm(false))}
        title="Replace the unsaved edits?"
        description="Reloading replaces the draft on this screen with the latest saved revision."
        confirmLabel="Reload and discard edits"
        onConfirm={() => {
          setConfirm(false);
          reload.mutate();
        }}
      />
    </>
  );
}

function ChapterNavigation({
  chapters,
  activeId,
  busy,
  onSelect,
  onAdd,
}: Readonly<{
  chapters: readonly ManuscriptChapter[];
  activeId: string;
  busy: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
}>) {
  return (
    <nav
      aria-label="Chapters"
      className="min-w-0 self-start rounded-[var(--radius-lg)] border border-line bg-surface p-3"
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-2">
        <h2 className="text-sm font-semibold">Chapters</h2>
        <IconButton
          label="Add chapter"
          size="sm"
          icon={<Plus size={16} />}
          disabled={busy || chapters.length >= CHAPTER_LIMIT}
          onClick={onAdd}
        />
      </div>
      <ol className="flex flex-col gap-1">
        {chapters.map(({ id, title }, index) => (
          <li key={id}>
            <button
              type="button"
              aria-current={id === activeId ? 'true' : undefined}
              className={cn(
                'grid min-h-10 w-full grid-cols-[2ch_1fr] items-baseline gap-2 rounded-[var(--radius-md)] px-2 py-2 text-left text-sm',
                id === activeId ? 'bg-accent-soft text-accent-text' : 'hover:bg-surface-2',
              )}
              onClick={() => onSelect(id)}
            >
              <span className="text-right text-xs tabular-nums opacity-75">{index + 1}</span>
              <span className="min-w-0 wrap-anywhere">{title.trim() || 'Untitled chapter'}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function ChapterFields({
  chapter,
  index,
  chapterCount,
  busy,
  editsPaused,
  onEdit,
  onMove,
  onRemove,
}: Readonly<{
  chapter: ManuscriptChapter;
  index: number;
  chapterCount: number;
  busy: boolean;
  editsPaused: boolean;
  onEdit: (change: Partial<Pick<ManuscriptChapter, 'title' | 'text'>>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}>) {
  const [removing, setRemoving] = useState(false);
  const titleError = chapter.title.trim() ? undefined : 'Enter a chapter title.';
  return (
    <section
      aria-label="Chapter editor"
      className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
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
      <Field label="Chapter title" error={titleError}>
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

export default function ManuscriptEditor({ initial }: Readonly<{ initial: Manuscript }>) {
  const editor = useManuscriptDraft(initial);
  const { busy, dirty, draft, setDraft, conflict, save, read, exporting } = editor;
  const [activeId, setActiveId] = useState(initial.chapters[0]!.id);
  const index = Math.max(
    0,
    draft.chapters.findIndex(({ id }) => id === activeId),
  );
  const chapter = draft.chapters[index]!;
  useEditableChapter(initial.id, chapter, busy, setDraft);
  const titleError = draft.title.trim() ? undefined : 'Enter a manuscript title.';
  const error = save.error ?? read.error ?? exporting.error;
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
  const moveChapter = (direction: -1 | 1) => {
    const ordered = [...draft.chapters];
    ordered.splice(index, 1);
    ordered.splice(index + direction, 0, chapter);
    replaceChapters(ordered);
  };
  const removeChapter = () => {
    const remaining = draft.chapters.filter(({ id }) => id !== chapter.id);
    replaceChapters(remaining);
    setActiveId(remaining[Math.min(index, remaining.length - 1)]!.id);
  };

  return (
    <>
      <header className="flex flex-col items-start gap-3">
        <Link to="/write" className={buttonClasses('ghost', 'sm', '-ml-2')}>
          <ArrowLeft size={15} /> All manuscripts
        </Link>
        <h1 className="max-w-full text-2xl font-semibold tracking-tight wrap-anywhere sm:text-3xl">
          {draft.title.trim() || 'Untitled manuscript'}
        </h1>
        <dl className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
          <div>
            <dt>{editor.saved.createdAtInferred ? 'First known save' : 'Created'}</dt>
            <dd>{manuscriptDate(editor.saved.createdAt)}</dd>
          </div>
          <div>
            <dt>Last edited</dt>
            <dd>{manuscriptDate(editor.saved.updatedAt)}</dd>
          </div>
          <div>
            <dt>Saved version</dt>
            <dd>{editor.saved.revision.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Chapters</dt>
            <dd>{draft.chapters.length.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Saved words</dt>
            <dd>{editor.saved.wordCount.toLocaleString()}</dd>
          </div>
        </dl>
        <DraftCommands editor={editor} />
      </header>
      <CrashRecovery editor={editor} />
      {conflict ? <DraftRecovery editor={editor} /> : null}
      {error && !conflict ? <Banner tone="error">{describeError(error)}</Banner> : null}
      <div className="grid gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-4 sm:grid-cols-2 sm:p-5">
        <Field label="Manuscript title" error={titleError}>
          {({ id, invalid, describedBy }) => (
            <Input
              id={id}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              maxLength={TITLE_LIMIT}
              disabled={editor.editsPaused}
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            />
          )}
        </Field>
        <Field label="Author (optional)">
          {({ id }) => (
            <Input
              id={id}
              maxLength={TITLE_LIMIT}
              disabled={editor.editsPaused}
              value={draft.author}
              onChange={(event) => setDraft({ ...draft, author: event.target.value })}
            />
          )}
        </Field>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(11rem,15rem)_minmax(0,1fr)]">
        <ChapterNavigation
          chapters={draft.chapters}
          activeId={chapter.id}
          busy={busy}
          onSelect={setActiveId}
          onAdd={addChapter}
        />
        <ChapterFields
          key={chapter.id}
          chapter={chapter}
          index={index}
          chapterCount={draft.chapters.length}
          busy={busy}
          editsPaused={editor.editsPaused}
          onEdit={editChapter}
          onMove={moveChapter}
          onRemove={removeChapter}
        />
      </div>
      <UnsavedDraftDialog
        dirty={dirty}
        saving={save.isPending}
        saveAndLeave={(proceed) => save.mutate(draft, { onSuccess: proceed })}
        error={save.error ? describeError(save.error) : undefined}
      />
    </>
  );
}
