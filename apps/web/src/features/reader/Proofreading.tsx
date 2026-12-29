// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Correct a spoken sentence in the reader without leaving the page.
 * Scope: Explicit proofreading mode, a pinned draft, revision checks and optional replay.
 * Does NOT belong: Re-segmenting saved text or replacing the source file.
 */
import { SpellCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDocumentEditor } from '@/api/documentEditorQueries';
import type { DocumentDetail } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { StatusRegion } from '@/components/ui/Feedback';
import { Textarea } from '@/components/ui/Field';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { useReaderRevision } from './ReaderDocumentTools';
import type { Passage } from './readerPassages';
import type { useDocumentTools } from './useDocumentTools';
import type { useReaderPosition } from './useReaderPosition';

function correction(passages: readonly Passage[], index: number, sectionIndex: number) {
  const passage = passages.find((p) => p.segments.some((s) => s.index === index))!;
  const position = index - passage.first;
  // Each sentence boundary in readerPassages is one space or newline. Never search by
  // text, as the same line can occur several times in the same paragraph.
  const start = passage.segments.slice(0, position).reduce((n, s) => n + s.text.length + 1, 0);
  const original = passage.segments[position]!.text;
  return { index, sectionIndex, passage, start, original };
}
type Target = ReturnType<typeof correction>;

function SentenceDraft({
  doc,
  target,
  version,
  close,
}: Readonly<{
  doc: DocumentDetail;
  target: Target;
  version: number;
  close: (saved: boolean) => void;
}>) {
  const { index, original, start, sectionIndex, passage } = target;
  const [expectedVersion] = useState(version);
  const [text, setText] = useState(original);
  const field = useRef<HTMLTextAreaElement>(null);
  const edit = useReaderRevision(doc, undefined);
  useEffect(() => {
    field.current!.focus();
  }, []);
  const stale = version !== expectedVersion;
  const replacement = text.trim();
  const disabled = stale || !replacement || replacement === original || edit.isPending;
  const save = (replay: boolean) => {
    const body = {
      expectedVersion,
      expectedText: passage.text,
      sectionIndex,
      paragraphIndex: passage.index,
      text:
        passage.text.slice(0, start) + replacement + passage.text.slice(start + original.length),
    };
    void edit.save({ mode: 'edit', body }, () => close(true), replay ? index : undefined);
  };
  return (
    <>
      <label className="block text-sm font-medium">
        Edit sentence {index + 1}
        <Textarea
          ref={field}
          rows={3}
          maxLength={2_000_000}
          disabled={edit.isPending}
          className="mt-1 resize-y font-serif text-base font-normal"
          value={text}
          onChange={(event) => setText(event.currentTarget.value)}
        />
      </label>
      {stale ? (
        <p role="alert">This document changed. Copy your correction and reopen the sentence.</p>
      ) : null}
      {edit.error ? <FailureBanner error={edit.error} /> : null}
      <div className="flex flex-wrap justify-end gap-1 max-md:pr-8 md:gap-2">
        <Button size="sm" disabled={edit.isPending} onClick={() => close(false)}>
          Cancel
        </Button>
        <Button size="sm" disabled={disabled} onClick={() => save(false)}>
          Save edit
        </Button>
        <Button size="sm" variant="primary" disabled={disabled} onClick={() => save(true)}>
          Save and replay
        </Button>
      </div>
    </>
  );
}

type Playback = ReturnType<typeof useReaderPosition>;
type Tools = Pick<ReturnType<typeof useDocumentTools>, 'local' | 'passages' | 'open'>;

export function useProofreading(doc: DocumentDetail, tools: Tools, playback: Playback) {
  const [enabled, setEnabled] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [saved, setSaved] = useState(false);
  const active = tools.local && enabled;
  const editor = useDocumentEditor(doc.id, active);
  const { viewed, activeIndex, speaking } = playback;
  const select = (index: number) => {
    if (target) return;
    if (playback.playingThis) playback.controller.pause();
    setTarget(correction(tools.passages, index, viewed));
  };
  const close = (success: boolean) => {
    setSaved(success);
    setTarget(null);
  };
  const toggle = () => {
    setSaved(false);
    setEnabled(!enabled);
  };
  return {
    toggle: (
      <Button
        variant="ghost"
        size="sm"
        icon={<SpellCheck size={14} />}
        aria-pressed={active}
        disabled={!!target}
        onClick={toggle}
      >
        Proofread
      </Button>
    ),
    select: active ? select : undefined,
    panel: active ? (
      <section
        aria-label="Proofreading"
        className="sticky top-1 z-10 mx-auto mb-4 grid max-h-[55dvh] max-w-3xl gap-2 overflow-auto rounded-[var(--radius-lg)] border border-accent/50 bg-surface p-3 shadow-sm"
      >
        {target && editor.data ? (
          <SentenceDraft doc={doc} target={target} version={editor.data.version} close={close} />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <StatusRegion className="mr-auto text-sm">
              {target ? (
                'Loading sentence…'
              ) : (
                <>{saved ? 'Edit saved. ' : null}Choose a sentence to edit.</>
              )}
            </StatusRegion>
            {!target && speaking === viewed && activeIndex !== null && tools.passages.length > 0 ? (
              <Button size="sm" onClick={() => select(activeIndex)}>
                Edit current sentence
              </Button>
            ) : null}
            {target ? (
              <Button size="sm" onClick={() => close(false)}>
                Cancel
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  onClick={() => tools.open({ mode: 'export', sectionIndex: viewed })}
                >
                  Export edits
                </Button>
                <Button size="sm" onClick={toggle}>
                  Done
                </Button>
              </>
            )}
          </div>
        )}
        {editor.error ? (
          <FailureBanner
            error={editor.error}
            action={<Button onClick={() => void editor.refetch()}>Retry</Button>}
          />
        ) : null}
      </section>
    ) : null,
  };
}
