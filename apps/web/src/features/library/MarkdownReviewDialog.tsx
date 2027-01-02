// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Review a single Markdown upload with the app's own reading preview.
 * Scope: Edit the draft, refresh the sample and add it while retaining the uploaded original.
 * Does NOT belong: Markdown parsing, batch uploads or permanent changes to the source file.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, ApiError, describeError } from '@/api/client';
import { keys } from '@/api/queries';
import { useUploadDocument } from './LargeDocument';
import type { components } from '@/api/schema.gen';
import type { DocumentDetail } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { closeOnly, Dialog } from '@/components/ui/Dialog';
import { LargeFileWarning } from '@/components/ui/LargeFileWarning';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Textarea } from '@/components/ui/Field';
import { EDITOR_TAB_HINT, editorTabMode } from '@/lib/editorTab';
import { keyedItems } from '@/lib/keyedItems';
import { indentMarkdownTextarea } from '@/lib/markdownIndent';

type MarkdownPreview = components['schemas']['MarkdownPreview'];
type ReadingPreview = components['schemas']['MarkdownReadingPreview'];
type ReviewInput = components['schemas']['MarkdownPreviewInput'];
type DraftSource = { file: File } | { document: { id: string; title: string } };
const REVIEW = '/api/documents/markdown-preview';

function Preview({ preview, current }: Readonly<{ preview: ReadingPreview; current: boolean }>) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="flex min-w-0 flex-col gap-2">
      <h3 id={heading} className="text-sm font-medium">
        Reading preview
      </h3>
      {current ? null : <p className="text-xs text-muted">Preview shows the last checked text.</p>}
      <div className="min-h-48 scrollbar-thin overflow-y-auto rounded-[var(--radius-md)] border border-line bg-surface-2 px-4 py-3 sm:h-80">
        <p className="mb-4 text-xs font-medium [overflow-wrap:anywhere] text-muted">
          {preview.title}
        </p>
        <div className="space-y-3 text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
          {keyedItems(preview.blocks, ({ kind, text }) => kind + ':' + text).map(
            ({ key, item: { kind, text } }) =>
              kind === 'heading' ? (
                <h4 key={key} className="font-semibold">
                  {text}
                </h4>
              ) : (
                <p key={key}>{text}</p>
              ),
          )}
        </div>
        {preview.truncated ? (
          <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
            Showing the start of this document.
          </p>
        ) : null}
      </div>
    </section>
  );
}

interface EditorProps {
  text: string;
  reading: ReadingPreview;
  current: boolean;
  saving: boolean;
  refreshing: boolean;
  onChange: (value: string) => void;
  refresh: () => void;
  reset: (() => void) | undefined;
}

function ReviewEditor({
  text,
  reading,
  current,
  saving,
  refreshing,
  onChange,
  refresh,
  reset,
}: Readonly<EditorProps>) {
  const [tabMode] = useState(editorTabMode);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-3">
        <Field label="Markdown source" hint={EDITOR_TAB_HINT}>
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              value={text}
              onBlur={tabMode.reset}
              onKeyDown={(event) => {
                const direction = tabMode.handle(event.nativeEvent);
                if (direction)
                  indentMarkdownTextarea(event.currentTarget, direction === 'outdent', onChange);
              }}
              onChange={(event) => onChange(event.target.value)}
              disabled={saving}
              className="h-80 font-mono"
              spellCheck={false}
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={current || !text.trim() || saving}
            loading={refreshing}
            onClick={refresh}
          >
            Preview changes
          </Button>
          {reset ? (
            <Button size="sm" variant="ghost" disabled={saving} onClick={reset}>
              Reset edits
            </Button>
          ) : null}
        </div>
      </div>
      <Preview preview={reading} current={current} />
    </div>
  );
}

interface ReviewActions {
  close: () => void;
  addOriginal: (() => void) | undefined;
  accept: (() => void) | undefined;
  acceptLabel: string;
  saving: boolean;
  canAccept: boolean;
  preparing: boolean;
}

function ReviewFooter({
  close,
  addOriginal,
  accept,
  acceptLabel,
  saving,
  canAccept,
  preparing,
}: Readonly<ReviewActions>) {
  return (
    <>
      <Button onClick={close} disabled={saving}>
        Cancel
      </Button>
      {addOriginal ? (
        <Button disabled={saving || preparing} onClick={addOriginal}>
          Add original
        </Button>
      ) : null}
      {accept ? (
        <Button
          variant="primary"
          loading={saving}
          disabled={!canAccept || preparing}
          onClick={accept}
        >
          {acceptLabel}
        </Button>
      ) : null}
    </>
  );
}

function ReviewError({
  error,
  code,
  canReload,
  reload,
}: Readonly<{
  error: Error;
  code: string | null;
  canReload: boolean;
  reload: () => void;
}>) {
  const retry = code === 'markdown_preview_expired' || (canReload && code === 'network_error');
  return (
    <Banner
      tone="error"
      action={
        retry ? (
          <Button variant="ghost" size="sm" onClick={reload}>
            Review again
          </Button>
        ) : undefined
      }
    >
      {describeError(error)}
    </Banner>
  );
}

function loadReview(source: DraftSource, signal: AbortSignal) {
  if ('document' in source) {
    return api<MarkdownPreview>(`/api/documents/${source.document.id}/markdown-preview`, {
      method: 'POST',
      signal,
    });
  }
  return api<MarkdownPreview>(REVIEW, {
    method: 'POST',
    query: { filename: source.file.name },
    body: source.file,
    signal,
  });
}

function useMarkdownReview(source: DraftSource, close: () => void) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const reviewId = useId();
  const [edits, setEdits] = useState<string | null>(null);
  const draft = useQuery({
    queryKey: ['markdown-review', reviewId],
    queryFn: ({ signal }) => loadReview(source, signal),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  const refresh = useMutation({
    mutationFn: async (input: { previewId: string; text: string }) => ({
      text: input.text,
      reading: await api<ReadingPreview>(`${REVIEW}/refresh`, { method: 'POST', json: input }),
    }),
  });
  const save = useMutation({
    mutationFn: (input: ReviewInput) =>
      api<DocumentDetail>(`${REVIEW}/commit`, { method: 'POST', json: input }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.documents }),
  });
  const upload = useUploadDocument();
  const original = draft.data;
  const text = edits ?? original?.text ?? '';
  const changed = Boolean(original && text !== original.text);
  const input = original && { previewId: original.id, ...(changed ? { text } : {}) };
  const reading = refresh.data?.reading ?? original?.reading;
  const shownText = refresh.data?.text ?? original?.text;
  const saving = save.isPending || upload.isPending;
  const error = [save.error, refresh.error, draft.error, upload.error].find(
    (failure) => failure !== null,
  );
  const code = error instanceof ApiError ? error.code : null;
  const openDocument = (document: DocumentDetail) => {
    close();
    void navigate(`/read/${document.id}`);
  };
  const reload = () => {
    refresh.reset();
    save.reset();
    void draft.refetch();
  };
  const reset = () => {
    setEdits(null);
    refresh.reset();
    save.reset();
  };
  const addOriginal =
    'file' in source && (changed || code === 'markdown_review_limit')
      ? () => {
          if (original) save.mutate({ previewId: original.id }, { onSuccess: openDocument });
          else
            upload.mutate(source.file, {
              onSuccess: (doc) => {
                if (doc) openDocument(doc);
              },
            });
        }
      : undefined;
  const saveDraft = (body: ReviewInput) => save.mutate(body, { onSuccess: openDocument });
  const preparing = refresh.isPending || draft.isFetching;
  return {
    prompt: upload.prompt,
    text,
    changed,
    input,
    reading,
    current: text === shownText,
    saving,
    preparing,
    loadingDraft: draft.isFetching,
    error,
    code,
    canReload: draft.isError,
    reload,
    reset,
    addOriginal,
    saveDraft,
    setEdits,
    refreshDraft: refresh.mutate,
  };
}

function ReviewBody({
  name,
  review,
}: Readonly<{ name: string; review: ReturnType<typeof useMarkdownReview> }>) {
  const { text, input, reading, changed, saving, preparing } = review;
  return (
    <div className="space-y-4">
      {review.prompt}
      <p className="text-sm font-medium [overflow-wrap:anywhere]">{name}</p>
      {review.loadingDraft ? <StatusRegion>Preparing reading preview…</StatusRegion> : null}
      {input && reading ? (
        <ReviewEditor
          text={text}
          reading={reading}
          current={review.current}
          saving={saving}
          refreshing={preparing}
          onChange={review.setEdits}
          reset={changed ? review.reset : undefined}
          refresh={() => review.refreshDraft({ previewId: input.previewId, text })}
        />
      ) : null}
      {review.error ? (
        <ReviewError
          error={review.error}
          code={review.code}
          canReload={review.canReload}
          reload={review.reload}
        />
      ) : null}
    </div>
  );
}

export function MarkdownReviewDialog({
  source,
  close,
}: Readonly<{ source: DraftSource; close: () => void }>) {
  const review = useMarkdownReview(source, close);
  const existing = 'document' in source;
  const name = existing ? source.document.title : source.file.name;
  const title = existing ? 'Edit Markdown source' : 'Review Markdown';
  const description = existing
    ? 'Save a revised copy in your Library. Your original document, reading edits, notes, cast and progress stay where they are.'
    : 'Check how this file will read. Edits apply to the library copy.';
  const { text, input, changed, saving, preparing } = review;
  const importLabel = changed ? 'Add with edits' : 'Add to library';
  return (
    <Dialog
      open
      onOpenChange={closeOnly(saving ? () => undefined : close)}
      onEscapeKeyDown={(event) => {
        if (changed || event.target instanceof HTMLTextAreaElement) event.preventDefault();
      }}
      title={title}
      description={description}
      size="xl"
      footer={
        <ReviewFooter
          close={close}
          addOriginal={review.addOriginal}
          accept={input ? () => review.saveDraft(input) : undefined}
          acceptLabel={existing ? 'Save revised copy' : importLabel}
          saving={saving}
          canAccept={Boolean(text.trim()) && (!existing || changed)}
          preparing={preparing}
        />
      }
    >
      {existing ? null : <LargeFileWarning bytes={source.file.size} />}
      <ReviewBody name={name} review={review} />
    </Dialog>
  );
}
