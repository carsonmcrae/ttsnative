// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Review and correct the text from selected scanned PDF pages before adding it to the library.
 * Scope: Preview small ranges from the same PDF, retain edits, and save them together.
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
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { FilePicker } from '@/components/ui/FilePicker';
import { LargeFileWarning } from '@/components/ui/LargeFileWarning';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { pluralize } from '@/lib/format';
import { precheck } from './UploadArea';

const MAX_PREVIEW_PAGES = 20;
const MAX_PREVIEW_RANGES = 32;

interface ReviewedDraft extends PdfPreview {
  selection: { first: string; last: string };
}

interface PreviewInput {
  file: File;
  firstPage: number;
  lastPage: number | undefined;
}

function rangeProblem(first: number, last: number | undefined, others: readonly PdfPreview[]) {
  if (!Number.isSafeInteger(first) || first < 1) return 'Enter a whole page number, starting at 1.';
  if (last !== undefined && (!Number.isSafeInteger(last) || last < first))
    return 'The last page must be at or after the first page.';
  if (last !== undefined && last - first >= MAX_PREVIEW_PAGES)
    return `Choose at most ${MAX_PREVIEW_PAGES} pages at a time.`;
  const end = last ?? first + MAX_PREVIEW_PAGES - 1;
  const overlap = others
    .flatMap((range) => range.pages)
    .some(({ page }) => page >= first && page <= end);
  return overlap
    ? 'These pages overlap a reviewed range. Choose pages you haven’t reviewed yet.'
    : null;
}

function validatePreview(
  file: File,
  first: number,
  last: number | undefined,
  ranges: readonly PdfPreview[],
) {
  if (!file.name.toLowerCase().endsWith('.pdf')) return 'Choose a PDF.';
  return precheck(file) ?? rangeProblem(first, last, ranges);
}

function replacePageText(range: ReviewedDraft, pageNumber: number, text: string): ReviewedDraft {
  return {
    ...range,
    pages: range.pages.map((page) => (page.page === pageNumber ? { ...page, text } : page)),
  };
}

function serializeRange(range: PdfPreview) {
  return { previewId: range.id, pages: range.pages.map(({ text }) => text) };
}

function commitBody(source: PdfPreview, ranges: readonly PdfPreview[]): PdfPreviewCommit {
  const primary = serializeRange(source);
  const additionalRanges = ranges.filter(({ id }) => id !== source.id).map(serializeRange);
  return additionalRanges.length ? { ...primary, additionalRanges } : primary;
}

function roomForAnotherRange(pdfPages: number, reviewed: number, rangeCount: number) {
  return reviewed < pdfPages && rangeCount < MAX_PREVIEW_RANGES;
}

function nextRange(ranges: readonly PdfPreview[]) {
  const seen = new Set(ranges.flatMap((range) => range.pages.map(({ page }) => page)));
  let first = 1;
  while (seen.has(first)) first++;
  let last = first;
  while (last + 1 < first + MAX_PREVIEW_PAGES && !seen.has(last + 1)) last++;
  return { first: String(first), last: last === first + MAX_PREVIEW_PAGES - 1 ? '' : String(last) };
}

function rangeLabel({ pages }: PdfPreview) {
  const numbers = pages.map(({ page }) => page);
  const start = Math.min(...numbers);
  const end = Math.max(...numbers);
  return start === end ? `Page ${start}` : `Pages ${start}–${end}`;
}

function ReviewedPages({
  draft,
  ranges,
  pageTotal,
  pending,
  choose,
  edit,
}: Readonly<{
  draft: PdfPreview;
  ranges: readonly PdfPreview[];
  pageTotal: number;
  pending: boolean;
  choose: (id: string) => void;
  edit: (id: string, pageNumber: number, text: string) => void;
}>) {
  return (
    <>
      <StatusRegion className="text-sm text-muted">
        The PDF has {pluralize(draft.pageCount, 'page')}. Reviewing {pluralize(pageTotal, 'page')}.
        You can save reviewed ranges together.
      </StatusRegion>
      {ranges.length > 1 ? (
        <Field label="Reviewed range" className="max-w-xs">
          {({ id }) => (
            <Select
              id={id}
              value={draft.id}
              disabled={pending}
              onChange={(event) => choose(event.target.value)}
            >
              {ranges.map((range) => (
                <option key={range.id} value={range.id}>
                  {rangeLabel(range)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ) : null}
      {draft.warnings.map((warning) => (
        <Banner key={warning} tone="warning">
          {warning}
        </Banner>
      ))}
      {draft.pages.map(({ page, text }) => (
        <Field key={page} label={`Page ${page} text`}>
          {({ id }) => (
            <Textarea
              id={id}
              className="min-h-32 font-serif"
              value={text}
              disabled={pending}
              onChange={(event) => edit(draft.id, page, event.target.value)}
            />
          )}
        </Field>
      ))}
    </>
  );
}

function RangeInputs({
  selecting,
  pending,
  keepFile,
  file,
  first,
  last,
  setSource,
  setFirst,
  setLast,
}: Readonly<{
  selecting: boolean;
  pending: boolean;
  keepFile: boolean;
  file: File | null;
  first: string;
  last: string;
  setSource: (source: File | null) => void;
  setFirst: (page: string) => void;
  setLast: (page: string) => void;
}>) {
  const fileNameId = useId();
  const rangeHintId = useId();
  return (
    <fieldset hidden={!selecting} disabled={pending} className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[var(--radius-md)] border border-line bg-surface-2 p-3">
        <FilePicker
          label="Choose PDF file"
          accept=".pdf,application/pdf"
          disabled={keepFile || pending}
          aria-describedby={fileNameId}
          onChange={(event) => setSource(event.currentTarget.files?.[0] ?? null)}
        />
        <p
          id={fileNameId}
          className="min-w-0 flex-[1_1_10rem] text-sm wrap-anywhere text-muted empty:sr-only"
        >
          {file?.name}
        </p>
      </div>
      <div className="grid max-w-sm grid-cols-2 gap-3">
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
        <Field label="Last page (optional)">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              min={1}
              aria-describedby={rangeHintId}
              value={last}
              onChange={(event) => setLast(event.target.value)}
            />
          )}
        </Field>
        <p id={rangeHintId} className="col-span-2 text-[13px] text-muted">
          Leave the last page blank to review up to {MAX_PREVIEW_PAGES} pages from the first page.
        </p>
      </div>
    </fieldset>
  );
}

function ReviewFooter({
  local,
  formId,
  draft,
  pageTotal,
  rangeCount,
  canGoBack,
  fileReady,
  hasText,
  previewPending,
  commitPending,
  pickRange,
  back,
  close,
}: Readonly<{
  local: boolean;
  formId: string;
  draft: ReviewedDraft | undefined;
  pageTotal: number;
  rangeCount: number;
  canGoBack: boolean;
  fileReady: boolean;
  hasText: boolean;
  previewPending: boolean;
  commitPending: boolean;
  pickRange: (range: ReviewedDraft, replace: boolean) => void;
  back: () => void;
  close: () => void;
}>) {
  if (!local) return <Button onClick={close}>Close</Button>;
  return (
    <>
      <Button onClick={close}>Cancel</Button>
      {draft ? (
        <Button onClick={() => pickRange(draft, true)} disabled={commitPending}>
          Change page range
        </Button>
      ) : null}
      {draft && roomForAnotherRange(draft.pageCount, pageTotal, rangeCount) ? (
        <Button onClick={() => pickRange(draft, false)} disabled={commitPending}>
          Add another range
        </Button>
      ) : null}
      {canGoBack ? (
        <Button onClick={back} disabled={previewPending}>
          Back to reviewed pages
        </Button>
      ) : null}
      <Button
        variant="primary"
        type="submit"
        form={formId}
        loading={previewPending || commitPending}
        disabled={draft ? !hasText : !fileReady}
      >
        {draft ? 'Add to library' : 'Preview pages'}
      </Button>
    </>
  );
}

export function PdfReviewDialog({ close }: Readonly<{ close: () => void }>) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const formId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [first, setFirst] = useState('1');
  const [last, setLast] = useState('');
  const [ranges, setRanges] = useState<ReviewedDraft[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(true);
  const [replacementId, setReplacementId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const active = ranges.find((range) => range.id === activeId);
  const draft = selecting ? undefined : active;
  const pageTotal = ranges.reduce((total, range) => total + range.pages.length, 0);
  const hasText = ranges.some((range) => range.pages.some(({ text }) => text.trim()));
  const preview = useMutation({
    mutationFn: ({ file: source, firstPage, lastPage }: PreviewInput) =>
      api<PdfPreview>('/api/documents/ocr-preview', {
        method: 'POST',
        query: { filename: source.name, firstPage, lastPage },
        body: source,
      }),
  });
  const commit = useMutation({
    mutationFn: (body: PdfPreviewCommit) =>
      api<DocumentDetail>('/api/documents/ocr-preview/commit', { method: 'POST', json: body }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.documents }),
  });
  const local = onThisComputer();

  const save = (source: PdfPreview) => {
    commit.mutate(commitBody(source, ranges), {
      onSuccess: (doc) => void navigate(`/read/${doc.id}`),
    });
  };

  const acceptPreview = (result: PdfPreview) => {
    const replacing = ranges.find(({ id }) => id === replacementId);
    const kept = new Map(replacing?.pages.map(({ page, text }) => [page, text]));
    const reviewed: ReviewedDraft = {
      ...result,
      selection: { first, last },
      pages: result.pages.map((page) => ({ ...page, text: kept.get(page.page) ?? page.text })),
    };
    setRanges([...ranges.filter(({ id }) => id !== replacementId), reviewed]);
    setActiveId(reviewed.id);
    setSelecting(false);
    setReplacementId(null);
  };

  const submit = () => {
    if (draft) {
      save(draft);
      return;
    }
    if (!file) return;
    const firstPage = Number(first);
    const lastPage = last ? Number(last) : undefined;
    const others = ranges.filter(({ id }) => id !== replacementId);
    const error = validatePreview(file, firstPage, lastPage, others);
    setProblem(error);
    if (!error) preview.mutate({ file, firstPage, lastPage }, { onSuccess: acceptPreview });
  };

  const pickRange = (source: ReviewedDraft, replace: boolean) => {
    setSelecting(true);
    setReplacementId(replace ? source.id : null);
    setProblem(null);
    preview.reset();
    commit.reset();
    const next = replace ? source.selection : nextRange(ranges);
    setFirst(next.first);
    setLast(next.last);
  };

  const backToReviewedPages = () => {
    setSelecting(false);
    setReplacementId(null);
    setProblem(null);
    preview.reset();
  };

  const editPage = (id: string, pageNumber: number, text: string) =>
    setRanges((current) =>
      current.map((range) => (range.id === id ? replacePageText(range, pageNumber, text) : range)),
    );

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
        <ReviewFooter
          local={local}
          formId={formId}
          draft={draft}
          pageTotal={pageTotal}
          rangeCount={ranges.length}
          canGoBack={selecting && Boolean(active)}
          fileReady={Boolean(file)}
          hasText={hasText}
          previewPending={preview.isPending}
          commitPending={commit.isPending}
          pickRange={pickRange}
          back={backToReviewedPages}
          close={close}
        />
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
            <ReviewedPages
              draft={draft}
              ranges={ranges}
              pageTotal={pageTotal}
              pending={commit.isPending}
              choose={setActiveId}
              edit={editPage}
            />
          ) : null}
          <RangeInputs
            selecting={selecting}
            pending={preview.isPending}
            keepFile={ranges.length > 0}
            file={file}
            first={first}
            last={last}
            setSource={setFile}
            setFirst={setFirst}
            setLast={setLast}
          />
          {selecting ? <LargeFileWarning bytes={file?.size} /> : null}
          {problem ? (
            <Banner tone="error" report={false}>
              {problem}
            </Banner>
          ) : null}
          {preview.isError || commit.isError ? (
            <Banner tone="error">{describeError(preview.error ?? commit.error)}</Banner>
          ) : null}
        </form>
      ) : null}
    </Dialog>
  );
}
