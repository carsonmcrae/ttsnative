// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Add documents to the library by file picker, drag-and-drop, pasting text or a web page.
 * Scope: File type checks, advisory size warnings, upload progress, server errors and pasted text.
 * Does NOT belong: Extraction rules (server) or library listing.
 */
import { ChevronDown, ClipboardPaste, FileUp, Globe, ScanText, UploadCloud } from 'lucide-react';
import { FailureBanner } from '@/components/ui/RecoverableError';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, describeError } from '@/api/client';
import { usePasteText } from '@/api/queries';
import { useUploadDocument } from './LargeDocument';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { reportError, type ErrorReport } from '@/lib/errorReports';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { LargeFileWarning } from '@/components/ui/LargeFileWarning';
import { Popover } from '@/components/ui/Menu';
import { IndeterminateBar } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { announceBatch, announceOperation, operationCallback } from '@/lib/operationSounds';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { SpeechMarksOption } from './SpeechMarksOption';

const ACCEPTED = '.txt,.md,.markdown,.pdf,.docx,.epub,.html,.htm,.fb2,.fb2.zip,.mobi,.azw,.azw3';
const ACCEPTED_EXTENSIONS = new Set(ACCEPTED.split(','));
// These errors affect the queue as a whole. Other errors belong to the current file.
const STOP_IMPORT = new Set(['lan_busy', 'document_limit', 'network_error', 'device_not_paired']);

/** The extension that decides a file's format; FB2 books are often zipped as ".fb2.zip". */
function extensionOf(name: string): string {
  const lower = name.toLowerCase();
  return lower.endsWith('.fb2.zip') ? '.fb2.zip' : lower.slice(lower.lastIndexOf('.'));
}

export function precheck(file: File): string | null {
  if (!ACCEPTED_EXTENSIONS.has(extensionOf(file.name)))
    return `“${file.name}” isn't a supported format. Use TXT, Markdown, PDF, DOCX, EPUB, HTML, FB2 or MOBI.`;
  if (file.size === 0) return `“${file.name}” is empty.`;
  return null;
}

type Outcome =
  | { filename: string; documentId: string }
  | { filename: string; error: string; report?: ErrorReport };
type UploadState =
  | { kind: 'uploading'; filename: string; bytes: number; number: number; total: number }
  | { kind: 'finished'; outcomes: Outcome[]; total: number };

async function uploadOne(
  file: File,
  upload: (file: File) => Promise<{ id: string } | null>,
  single: boolean,
  onStart: () => void,
): Promise<{ outcome: Outcome | null; stop: boolean }> {
  const filename = file.name;
  const problem = precheck(file);
  if (problem) return { outcome: { filename, error: problem }, stop: false };
  onStart();
  try {
    const document = await upload(file);
    return { outcome: document ? { filename, documentId: document.id } : null, stop: false };
  } catch (error_) {
    const message =
      error_ instanceof ApiError && error_.code === 'text_limit' && !onThisComputer()
        ? 'Add this large file on the computer running TTSNative. You can then read it here.'
        : describeError(error_);
    return {
      outcome: {
        filename,
        report: reportError(error_, 'mutation'),
        error: single ? message : `${filename}: ${message}`,
      },
      stop: error_ instanceof ApiError && STOP_IMPORT.has(error_.code),
    };
  }
}

export function useDocumentIntake() {
  const { mutateAsync: upload, prompt } = useUploadDocument();
  const navigate = useNavigate();
  const [state, setState] = useState<UploadState | null>(null);
  const [markdownFile, setMarkdownFile] = useState<File | null>(null);
  const busy = useRef(false);
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const submit = useCallback(
    async (files: readonly File[]) => {
      if (busy.current || markdownFile || files.length === 0) return;
      const first = files[0];
      if (
        files.length === 1 &&
        first &&
        ['.md', '.markdown'].includes(extensionOf(first.name)) &&
        !precheck(first) &&
        onThisComputer()
      ) {
        setState(null);
        setMarkdownFile(first);
        return;
      }
      busy.current = true;
      const total = files.length;
      const single = total === 1;
      const outcomes: Outcome[] = [];
      for (const [index, file] of files.entries()) {
        if (!active.current) break;
        const { outcome, stop } = await uploadOne(file, upload, single, () =>
          setState({
            kind: 'uploading',
            filename: file.name,
            bytes: file.size,
            number: index + 1,
            total,
          }),
        );
        if (!outcome) continue;
        if (single && 'documentId' in outcome && active.current) {
          busy.current = false;
          setState(null);
          announceOperation('completed');
          void navigate(`/read/${outcome.documentId}`);
          return;
        }
        outcomes.push(outcome);
        if (stop) break;
      }
      busy.current = false;
      if (active.current) {
        if (!outcomes.length) {
          setState(null);
          return;
        }
        announceBatch(
          outcomes.filter((outcome) => 'documentId' in outcome).length,
          outcomes.length,
          'completed',
        );
        setState({ kind: 'finished', outcomes, total });
      }
    },
    [markdownFile, navigate, upload],
  );
  return {
    submit,
    prompt,
    state,
    markdownFile,
    closeMarkdown: () => setMarkdownFile(null),
    dismiss: () => setState(null),
  };
}

export function PasteTextDialog({
  open,
  onOpenChange,
}: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void }>) {
  const paste = usePasteText();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [marks, setMarks] = useState(false);
  const submit = () =>
    paste.mutate(
      { text, speechMarks: marks, ...(title.trim() ? { title: title.trim() } : {}) },
      {
        onSuccess: (document) => {
          announceOperation('completed');
          onOpenChange(false);
          setText('');
          setTitle('');
          void navigate(`/read/${document.id}`);
        },
        onError: operationCallback('failed'),
      },
    );
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Paste text"
      description="Anything you paste is stored only on this computer."
      size="lg"
      footer={
        <>
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            variant="primary"
            onClick={submit}
            loading={paste.isPending}
            disabled={!text.trim()}
          >
            Add to library
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Title (optional)">
          {({ id }) => (
            <Input
              id={id}
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Untitled"
            />
          )}
        </Field>
        <Field label="Text" hint={`${text.length.toLocaleString()} characters`}>
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              value={text}
              onChange={(event) => setText(event.target.value)}
              className="min-h-64 font-serif text-[15px]"
              placeholder="Paste or type the text you want to hear…"
            />
          )}
        </Field>
        <SpeechMarksOption checked={marks} onCheckedChange={setMarks} />
        {paste.isError ? <FailureBanner error={paste.error} /> : null}
      </div>
    </Dialog>
  );
}

interface DropTargetProps {
  onFiles: (files: File[]) => void;
  busy: boolean;
  children: ReactNode;
  className?: string;
}

/** The drag's data when it carries files (other drags, such as selected text, are ignored). */
function fileTransfer(event: DragEvent): DataTransfer | null {
  const transfer = event.dataTransfer;
  if (!transfer?.types.includes('Files')) return null;
  event.preventDefault();
  return transfer;
}

/**
 * Tracks files dragged over `element` and hands them to `onFiles`. Dropping is a pointer
 * shortcut only (the "Upload documents" button is the keyboard path), so the element stays a plain,
 * non-interactive container and the drag listeners are attached to it directly.
 */
function useFileDrop(element: HTMLElement | null, onFiles: (files: File[]) => void): boolean {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  useEffect(() => {
    if (!element) return undefined;
    const move = (event: DragEvent, change: number) => {
      if (!fileTransfer(event)) return;
      depth.current += change;
      setDragging(depth.current > 0);
    };
    const onEnter = (event: DragEvent) => move(event, 1);
    const onLeave = (event: DragEvent) => move(event, -1);
    const onOver = (event: DragEvent) => move(event, 0);
    const onDrop = (event: DragEvent) => {
      const transfer = fileTransfer(event);
      depth.current = 0;
      setDragging(false);
      if (transfer) onFiles(Array.from(transfer.files));
    };
    element.addEventListener('dragenter', onEnter);
    element.addEventListener('dragleave', onLeave);
    element.addEventListener('dragover', onOver);
    element.addEventListener('drop', onDrop);
    return () => {
      element.removeEventListener('dragenter', onEnter);
      element.removeEventListener('dragleave', onLeave);
      element.removeEventListener('dragover', onOver);
      element.removeEventListener('drop', onDrop);
    };
  }, [element, onFiles]);
  return dragging;
}

export function DropTarget({ onFiles, busy, children, className }: Readonly<DropTargetProps>) {
  const [zone, setZone] = useState<HTMLDivElement | null>(null);
  const dragging = useFileDrop(zone, onFiles);
  return (
    <div
      ref={setZone}
      data-interface-file-drop={!busy || undefined}
      className={cn('relative', className)}
    >
      {children}
      {dragging ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[var(--radius-xl)] border-2 border-dashed border-accent bg-accent-soft/90">
          <p className="flex items-center gap-2 text-base font-medium text-accent-text">
            <UploadCloud size={22} />
            {busy ? 'Wait for the current upload to finish' : 'Drop to add to your library'}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function UploadButtons({
  onFiles,
  onPaste,
  onWebPage,
  onReviewPdf,
  busy,
}: Readonly<{
  onFiles: (files: File[]) => void;
  onPaste: () => void;
  onWebPage: () => void;
  onReviewPdf: () => void;
  busy: boolean;
}>) {
  const input = useRef<HTMLInputElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const choose = (open: () => void) => {
    setMoreOpen(false);
    open();
  };
  return (
    <>
      <Button
        variant="primary"
        icon={<FileUp size={16} />}
        onClick={() => input.current?.click()}
        disabled={busy}
      >
        Upload documents
      </Button>
      <Button icon={<ClipboardPaste size={16} />} onClick={onPaste} disabled={busy}>
        Paste text
      </Button>
      <Popover
        label="More import options"
        side="bottom"
        align="end"
        open={moreOpen}
        onOpenChange={setMoreOpen}
        trigger={
          <Button disabled={busy}>
            More import options <ChevronDown size={14} aria-hidden="true" />
          </Button>
        }
      >
        <div className="grid gap-0.5">
          <Button
            variant="ghost"
            className="justify-start"
            icon={<Globe size={16} aria-hidden="true" />}
            onClick={() => choose(onWebPage)}
            disabled={busy}
          >
            Import a web page
          </Button>
          <Button
            variant="ghost"
            className="justify-start"
            icon={<ScanText size={16} aria-hidden="true" />}
            onClick={() => choose(onReviewPdf)}
            disabled={busy}
          >
            Review a scanned PDF
          </Button>
        </div>
      </Popover>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPTED}
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose documents to upload"
        data-testid="file-input"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files as FileList);
          onFiles(files);
          event.currentTarget.value = '';
        }}
      />
    </>
  );
}

export function UploadStatus({
  state,
  onDismiss,
}: Readonly<{ state: UploadState | null; onDismiss: () => void }>) {
  if (!state) return null;
  if (state.kind === 'uploading') {
    return (
      <div className="mb-6 grid gap-3">
        <LargeFileWarning bytes={state.bytes} />
        <StatusRegion
          label="Document import progress"
          className="rounded-[var(--radius-lg)] border border-line bg-surface p-4"
        >
          <p className="mb-3 text-sm">
            Reading <span className="font-medium [overflow-wrap:anywhere]">{state.filename}</span>…
            {state.total > 1 ? ` File ${state.number} of ${state.total}` : null}
          </p>
          <IndeterminateBar />
        </StatusRegion>
      </div>
    );
  }
  const { outcomes, total } = state;
  const errors = outcomes.filter((outcome) => 'error' in outcome);
  const added = outcomes.length - errors.length;
  const unattempted = total - outcomes.length;
  return (
    <Banner
      tone={errors.length === 0 ? 'success' : 'error'}
      report={total === 1 ? errors[0]!.report : false}
      title={
        total === 1 ? "That document couldn't be added" : `Added ${added} of ${total} documents`
      }
      className="mb-6"
      action={
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          Dismiss
        </Button>
      }
    >
      {total === 1 ? (
        errors.map(({ error }) => error)
      ) : (
        <>
          <ul className="list-disc space-y-1 pl-4 [overflow-wrap:anywhere]">
            {outcomes.map((outcome, index) => (
              <li key={`${index}-${outcome.filename}`}>
                {'documentId' in outcome ? (
                  <Link className="text-accent-text underline" to={`/read/${outcome.documentId}`}>
                    {outcome.filename}
                  </Link>
                ) : (
                  <>
                    {outcome.error}
                    <ErrorReference report={outcome.report} />
                  </>
                )}
              </li>
            ))}
          </ul>
          {unattempted > 0 ? <p>Skipped {unattempted} from this selection.</p> : null}
        </>
      )}
    </Banner>
  );
}
