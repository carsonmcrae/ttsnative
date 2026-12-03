// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Inspect the edit journal and undo, redo or restore its text.
 * Scope: Section and paragraph locations, dates, changed spans, and confirmation of bulk restores.
 * Does NOT belong: Replaying journal entries or rewriting imported files.
 */
import { ChevronDown } from 'lucide-react';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { useState } from 'react';
import { describeError } from '@/api/client';
import type { EditorState, EditOut, RestoreRequest, SectionOut } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';

const ACTIONS: Readonly<Record<EditOut['action'], string>> = {
  edit: 'Edit',
  undo: 'Undo',
  redo: 'Redo',
  restore: 'Restore',
};

function diff(before: string, after: string) {
  const left = Array.from(before);
  const right = Array.from(after);
  const limit = Math.min(left.length, right.length);
  let start = 0;
  while (start < limit && left[start] === right[start]) start++;
  let end = 0;
  while (end < limit - start && left[left.length - 1 - end] === right[right.length - 1 - end])
    end++;
  return {
    prefix: left.slice(0, start).join(''),
    removed: left.slice(start, left.length - end).join(''),
    added: right.slice(start, right.length - end).join(''),
    suffix: left.slice(left.length - end).join(''),
  };
}

function ChangeText({ edit }: Readonly<{ edit: EditOut }>) {
  const { prefix, removed, added, suffix } = diff(edit.before, edit.after);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="min-w-0 rounded-[var(--radius-md)] bg-surface-2 p-3">
        <p className="mb-1 text-xs font-medium text-muted">Before this change</p>
        <p className="max-h-48 overflow-y-auto text-sm wrap-anywhere whitespace-pre-wrap">
          {prefix}
          <del className="bg-danger/15 text-danger">{removed}</del>
          {suffix}
        </p>
      </div>
      <div className="min-w-0 rounded-[var(--radius-md)] bg-surface-2 p-3">
        <p className="mb-1 text-xs font-medium text-muted">After this change</p>
        <p className="max-h-48 overflow-y-auto text-sm wrap-anywhere whitespace-pre-wrap">
          {prefix}
          <ins className="bg-accent-soft text-accent-text">{added}</ins>
          {suffix}
        </p>
      </div>
    </div>
  );
}

interface HistoryProps {
  editor: EditorState | undefined;
  sections: readonly SectionOut[];
  sectionIndex: number;
  loadingError: unknown;
  error: unknown;
  busy: boolean;
  onRetry: () => void;
  onRestore: (request: RestoreRequest, done?: () => void) => void;
  onClose: () => void;
}

const RESTORE_TITLES = {
  section: 'Restore this section?',
  document: 'Restore the original reading text?',
};
type RestoreScope = keyof typeof RESTORE_TITLES;

function HistoryEntries({
  editor,
  sections,
  sectionIndex,
  busy,
  onRestore,
  setRestore,
  loadingError,
  onRetry,
}: Readonly<
  Omit<HistoryProps, 'onClose' | 'error'> & { setRestore: (scope: RestoreScope) => void }
>) {
  if (!editor)
    return loadingError ? (
      <Banner tone="error" action={<Button onClick={onRetry}>Retry</Button>}>
        {describeError(loadingError)}
      </Banner>
    ) : (
      <StatusRegion label="Loading edit history">Loading edit history…</StatusRegion>
    );
  const active = editor.history.filter((edit) => edit.action === 'edit' && edit.active);
  return (
    <>
      {editor.history.length === 0 ? (
        <p className="rounded-[var(--radius-md)] bg-surface-2 p-4 text-sm text-muted">
          No edits yet.
        </p>
      ) : null}
      {active.length ? (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy || !active.some((edit) => edit.sectionIndex === sectionIndex)}
            onClick={() => setRestore('section')}
          >
            Restore this section
          </Button>
          <Button disabled={busy} onClick={() => setRestore('document')}>
            Restore original
          </Button>
        </div>
      ) : null}
      {editor.history.map((edit) => {
        const location = sections[edit.sectionIndex]?.title;
        const status = edit.active ? ' · Active' : ' · Reverted';
        return (
          <details
            key={edit.version}
            className="group rounded-[var(--radius-md)] border border-line bg-surface"
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--radius-md)] p-3 text-sm font-medium hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
              <span className="wrap-anywhere">
                {ACTIONS[edit.action]} · Version {edit.version} · {location} · Paragraph{' '}
                {edit.paragraphIndex + 1}
              </span>
              <ChevronDown
                size={16}
                className="shrink-0 text-muted group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="grid gap-3 border-t border-line p-3">
              <p className="text-xs text-muted">
                <time dateTime={edit.createdAt}>{new Date(edit.createdAt).toLocaleString()}</time>
                {edit.action === 'edit' && status}
              </p>
              {edit.indentationChanged ? (
                <p className="text-sm">Paragraph indentation changed.</p>
              ) : null}
              {edit.before !== edit.after ? <ChangeText edit={edit} /> : null}
              {edit.action === 'edit' ? (
                <Button
                  className="justify-self-start"
                  disabled={busy}
                  onClick={() =>
                    onRestore({ expectedVersion: editor.version, editId: edit.version })
                  }
                >
                  {edit.active ? 'Undo edit' : 'Redo edit'}
                </Button>
              ) : null}
            </div>
          </details>
        );
      })}
    </>
  );
}

export function DocumentHistoryDialog({
  editor,
  sections,
  sectionIndex,
  loadingError,
  error,
  busy,
  onRetry,
  onRestore,
  onClose,
}: Readonly<HistoryProps>) {
  const [restore, setRestore] = useState<RestoreScope | null>(null);
  const sectionTitle = sections[sectionIndex]?.title;
  return (
    <Dialog
      open
      title={restore ? RESTORE_TITLES[restore] : 'Edit history'}
      description={
        restore
          ? 'This restores the text and paragraph indentation and keeps the edit history. Comments whose passages change may become detached.'
          : undefined
      }
      size="lg"
      onOpenChange={() => {
        if (busy) return;
        if (restore) setRestore(null);
        else onClose();
      }}
      footer={
        restore ? (
          <>
            <Button onClick={() => setRestore(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => {
                if (editor)
                  onRestore(
                    {
                      expectedVersion: editor.version,
                      ...(restore === 'section' ? { sectionIndex } : {}),
                    },
                    () => setRestore(null),
                  );
              }}
            >
              {restore === 'section' ? 'Restore section' : 'Restore document'}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        {error ? <FailureBanner error={error} /> : null}
        {restore ? (
          <p className="text-sm">
            Restore {restore === 'section' ? sectionTitle : 'every section'} to its original reading
            text.
          </p>
        ) : (
          <HistoryEntries
            editor={editor}
            sections={sections}
            sectionIndex={sectionIndex}
            busy={busy}
            onRestore={onRestore}
            setRestore={setRestore}
            loadingError={loadingError}
            onRetry={onRetry}
          />
        )}
      </div>
    </Dialog>
  );
}
