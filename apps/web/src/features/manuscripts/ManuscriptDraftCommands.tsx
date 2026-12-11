// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Save, compare and recover the current Writing Desk draft.
 * Scope: Commands and status shared by the Writing Desk and Book Composer.
 * Does NOT belong: Draft persistence, chapter editing or workspace layout.
 */
import { BookOpen, History, Save } from 'lucide-react';
import { useState } from 'react';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { manuscriptDate, validManuscript } from './manuscriptData';
import { ManuscriptDownload } from './ManuscriptDownload';
import { ManuscriptHistory } from './ManuscriptHistory';
import { ManuscriptProtectionStatus } from './ManuscriptProtectionStatus';
import type { useManuscriptDraft } from './useManuscriptDraft';

type Editor = ReturnType<typeof useManuscriptDraft>;

function draftStatus(editor: Editor, valid: boolean) {
  const { autosave, conflict, dirty, save } = editor;
  if (save.isPending) return 'Saving draft…';
  if (!dirty) return 'Draft saved.';
  return autosave && valid && !save.isError && !conflict
    ? 'Unsaved changes · autosave pending'
    : 'Unsaved changes';
}

export function DraftCommands({ editor }: Readonly<{ editor: Editor }>) {
  const [history, setHistory] = useState(false);
  const { autosave, busy, conflict, dirty, draft, exporting, read, save, saved, restore } = editor;
  const valid = validManuscript(draft);
  const hasText = draft.chapters.some(({ text }) => text.trim());
  const needsSave = busy || dirty;
  return (
    <div data-draft-commands className="flex flex-col gap-2">
      <div data-draft-actions className="flex flex-wrap items-center gap-2">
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
        <ManuscriptProtectionStatus id={saved.id} revision={saved.revision} />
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

export function ManuscriptDraftFeedback({ editor }: Readonly<{ editor: Editor }>) {
  const { save, read, exporting, conflict } = editor;
  const error = [save.error, read.error, exporting.error].find(Boolean);
  return (
    <>
      <CrashRecovery editor={editor} />
      {conflict ? <DraftRecovery editor={editor} /> : null}
      {error && !conflict ? <Banner tone="error">{describeError(error)}</Banner> : null}
    </>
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
