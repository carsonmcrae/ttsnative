// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Review and correct the text from selected scanned PDF pages before adding it to the library.
 * Scope: Select a PDF and page range, request local extraction, edit the recognized text and save it.
 * Does NOT belong: OCR execution, storage, or the ordinary upload path.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, describeError } from '@/api/client';
import { keys } from '@/api/queries';
import type { DocumentDetail, PdfPreview, PdfPreviewCommit } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { pluralize } from '@/lib/format';
import { precheck } from './UploadArea';

const MAX_PREVIEW_PAGES = 20;

interface PreviewInput {
  file: File;
  firstPage: number;
  lastPage?: number;
}

function rangeProblem(first: number, last: number | undefined): string | null {
  if (!Number.isSafeInteger(first) || first < 1) return 'Enter a whole page number, starting at 1.';
  if (last === undefined) return null;
  if (!Number.isSafeInteger(last) || last < first)
    return 'The last page must be at or after the first page.';
  if (last - first >= MAX_PREVIEW_PAGES)
    return `Choose at most ${MAX_PREVIEW_PAGES} pages at a time.`;
  return null;
}

export function PdfReviewDialog({ close }: Readonly<{ close: () => void }>) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const formId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [first, setFirst] = useState('1');
  const [last, setLast] = useState('');
  const [draft, setDraft] = useState<PdfPreview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const preview = useMutation({
    mutationFn: ({ file: source, firstPage, lastPage }: PreviewInput) =>
      api<PdfPreview>('/api/documents/ocr-preview', {
        method: 'POST',
        query: { filename: source.name, firstPage, lastPage },
        body: source,
      }),
  });
  const commit = useMutation({
    mutationFn: (source: PdfPreview) =>
      api<DocumentDetail>('/api/documents/ocr-preview/commit', {
        method: 'POST',
        json: {
          previewId: source.id,
          pages: source.pages.map((page) => page.text),
        } satisfies PdfPreviewCommit,
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.documents }),
  });
  const local = onThisComputer();

  const submit = () => {
    if (draft) {
      commit.mutate(draft, { onSuccess: (doc) => void navigate(`/read/${doc.id}`) });
      return;
    }
    if (!file) return;
    const firstPage = Number(first);
    const lastPage = last ? Number(last) : undefined;
    const error = file.name.toLowerCase().endsWith('.pdf')
      ? (precheck(file) ?? rangeProblem(firstPage, lastPage))
      : 'Choose a PDF.';
    setProblem(error);
    if (!error)
      preview.mutate(
        { file, firstPage, ...(lastPage === undefined ? {} : { lastPage }) },
        { onSuccess: setDraft },
      );
  };

  const back = () => {
    setDraft(null);
    commit.reset();
  };

  const editPage = (source: PdfPreview, index: number, text: string) => {
    const pages = source.pages.map((page, i) => (i === index ? { ...page, text } : page));
    setDraft({ ...source, pages });
  };

  return (
    <Dialog
      open
      onOpenChange={close}
      title="Review a scanned PDF"
      description={
        local
          ? 'Check the text from selected pages before adding it to your library.'
          : 'Previewing and correcting scanned pages is available on the computer running TTSNative.'
      }
      size="lg"
      footer={
        <>
          <Button onClick={close}>{local ? 'Cancel' : 'Close'}</Button>
          {draft ? (
            <Button onClick={back} disabled={commit.isPending}>
              Change page range
            </Button>
          ) : null}
          {local ? (
            <Button
              variant="primary"
              type="submit"
              form={formId}
              loading={preview.isPending || commit.isPending}
              disabled={draft ? !draft.pages.some((page) => page.text.trim()) : !file}
            >
              {draft ? 'Add to library' : 'Preview pages'}
            </Button>
          ) : null}
        </>
      }
    >
      {local ? (
        <form
          id={formId}
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {draft ? (
            <>
              <StatusRegion className="text-sm text-muted">
                The PDF has {pluralize(draft.pageCount, 'page')}. Correct any mistakes below.
                Changing the page range clears these edits.
              </StatusRegion>
              {draft.warnings.map((warning) => (
                <Banner key={warning} tone="warning">
                  {warning}
                </Banner>
              ))}
              {draft.pages.map(({ page, text }, index) => (
                <Field key={page} label={`Page ${page} text`}>
                  {({ id }) => (
                    <Textarea
                      id={id}
                      className="min-h-32 font-serif"
                      value={text}
                      disabled={commit.isPending}
                      onChange={(event) => editPage(draft, index, event.target.value)}
                    />
                  )}
                </Field>
              ))}
            </>
          ) : null}
          <fieldset
            hidden={draft !== null}
            disabled={preview.isPending}
            className="min-w-0 space-y-4"
          >
            <Field label="PDF file" hint={file?.name}>
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  type="file"
                  accept=".pdf,application/pdf"
                  aria-describedby={describedBy}
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
              )}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First page">
                {({ id }) => (
                  <Input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={first}
                    onChange={(event) => setFirst(event.target.value)}
                  />
                )}
              </Field>
              <Field
                label="Last page (optional)"
                hint={`Leave blank to review up to ${MAX_PREVIEW_PAGES} pages from the first page.`}
              >
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    aria-describedby={describedBy}
                    value={last}
                    onChange={(event) => setLast(event.target.value)}
                  />
                )}
              </Field>
            </div>
          </fieldset>
          {problem ? <Banner tone="error">{problem}</Banner> : null}
          {preview.isError || commit.isError ? (
            <Banner tone="error">{describeError(preview.error ?? commit.error)}</Banner>
          ) : null}
        </form>
      ) : null}
    </Dialog>
  );
}
