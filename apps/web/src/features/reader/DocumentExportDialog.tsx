// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Download a local document version or open its browser print preview.
 * Scope: Browser downloads and their history, script-free HTML preview, and explicit Word comments.
 * Does NOT belong: Audio exports, filesystem access or external upload.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { useRef, useState } from 'react';
import { apiBlob, describeError } from '@/api/client';
import { exportKeys } from '@/api/exportQueries';
import type { DocumentDetail, EditorState } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Checkbox, Field, Select } from '@/components/ui/Field';

type Format = 'source' | 'docx' | 'txt' | 'md' | 'html' | 'pdf';

function downloadFile(blob: Blob, title: string, extension: string) {
  const safeTitle = title.replace(/[^\p{L}\p{N}\- ]+/gu, '').trim();
  const name = Array.from(safeTitle).slice(0, 100).join('') || 'Document';
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name + '.' + extension;
  link.click();
  // The browser may start consuming the URL asynchronously.
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ExportDetails({ format, hasSource }: Readonly<{ format: Format; hasSource: boolean }>) {
  const source = format === 'source';
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-md)] bg-surface-2 p-3 text-sm text-muted">
      {source ? (
        <p>This downloads the preserved file in its imported format.</p>
      ) : (
        <p>
          Exports use the reading text and available formatting. Layout, images, links and scanned
          content may differ from the imported file.
        </p>
      )}
      {format === 'docx' ? (
        <p>You can import the Word file into Google Docs. This download stays on your device.</p>
      ) : null}
      {hasSource ? null : (
        <p>
          The imported file is unavailable for this library entry. You can export its original
          reading text instead.
        </p>
      )}
    </div>
  );
}

function useDocumentDownload({
  doc,
  format,
  version,
  includeComments,
  setPreview,
  setDownloaded,
}: Readonly<{
  doc: DocumentDetail;
  format: Format;
  version: string;
  includeComments: boolean;
  setPreview: (html: string) => void;
  setDownloaded: (ready: boolean) => void;
}>) {
  const client = useQueryClient();
  const printPreview = format === 'pdf';
  return useMutation({
    mutationFn: () =>
      apiBlob('/api/documents/' + doc.id + '/document-export', {
        query: {
          format: printPreview ? 'html' : format,
          preview: printPreview ? true : undefined,
          version: format !== 'source' && version !== '' ? Number(version) : undefined,
          includeComments: includeComments ? true : undefined,
        },
      }),
    onSuccess: async (blob) => {
      if (printPreview) {
        setPreview(await blob.text());
      } else {
        const extension = doc.fileType === 'paste' ? 'txt' : doc.fileType;
        downloadFile(blob, doc.title, format === 'source' ? extension : format);
        setDownloaded(true);
        void client.invalidateQueries({ queryKey: exportKeys.documentHistory });
      }
    },
  });
}

function ExportForm({
  doc,
  editor,
  onClose,
}: Readonly<{ doc: DocumentDetail; editor: EditorState; onClose: () => void }>) {
  const [format, setFormat] = useState<Format>('docx');
  const [version, setVersion] = useState('');
  const [includeComments, setIncludeComments] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewReady, setPreviewReady] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const source = format === 'source';
  const wordComments = format === 'docx' && version === '';
  const request = useDocumentDownload({
    doc,
    format,
    version,
    includeComments: wordComments && includeComments,
    setPreview,
    setDownloaded,
  });
  const submit = () => {
    setDownloaded(false);
    request.mutate();
  };
  return (
    <Dialog
      open
      size={preview ? 'xl' : 'lg'}
      title={preview ? 'Print preview' : 'Export document'}
      onOpenChange={() => {
        if (!request.isPending) onClose();
      }}
      footer={
        preview ? (
          <>
            <Button
              onClick={() => {
                setPreview(null);
                setPreviewReady(false);
              }}
            >
              Back
            </Button>
            <Button
              variant="primary"
              disabled={!previewReady}
              onClick={() => frame.current?.contentWindow?.print()}
            >
              Open print options
            </Button>
          </>
        ) : (
          <>
            <Button disabled={request.isPending} onClick={onClose}>
              Close
            </Button>
            <Button variant="primary" loading={request.isPending} onClick={submit}>
              {format === 'pdf' ? 'Preview PDF' : 'Download'}
            </Button>
          </>
        )
      }
    >
      {preview ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            Choose Save as PDF in your print options if it is available. The preview uses reflowed
            reading text and retains the chapter breaks.
          </p>
          <iframe
            ref={frame}
            title="Printable document"
            sandbox="allow-same-origin allow-modals"
            srcDoc={preview}
            onLoad={() => setPreviewReady(true)}
            className="h-[48dvh] rounded-[var(--radius-md)] border border-line bg-white"
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Format" className="min-w-0">
              {({ id }) => (
                <Select
                  id={id}
                  className="truncate"
                  disabled={request.isPending}
                  value={format}
                  onChange={(event) => {
                    setFormat(event.target.value as Format);
                    setIncludeComments(false);
                    setDownloaded(false);
                    request.reset();
                  }}
                >
                  <option value="docx">Word (.docx)</option>
                  <option value="pdf">PDF through print</option>
                  <option value="txt">Plain text (.txt)</option>
                  <option value="md">Markdown (.md)</option>
                  <option value="html">Printable HTML (.html)</option>
                  <option value="source" disabled={!editor.hasSource}>
                    Original imported file
                  </option>
                </Select>
              )}
            </Field>
            {!source && (
              <Field label="Version" className="min-w-0">
                {({ id }) => (
                  <Select
                    id={id}
                    className="truncate"
                    disabled={request.isPending}
                    value={version}
                    onChange={(event) => {
                      setVersion(event.target.value);
                      setIncludeComments(false);
                      setDownloaded(false);
                      request.reset();
                    }}
                  >
                    <option value="">Current reading text</option>
                    <option value="0">Original reading text</option>
                    {editor.history.map((item) => (
                      <option key={item.version} value={item.version}>
                        Version {item.version} · {new Date(item.createdAt).toLocaleString()}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
          </div>
          {wordComments && (
            <Checkbox
              checked={includeComments}
              onCheckedChange={(value) => {
                if (!request.isPending) setIncludeComments(value);
              }}
              label="Include private comments as Word comments"
            />
          )}
          <ExportDetails format={format} hasSource={editor.hasSource} />
          {request.isError && <FailureBanner error={request.error} />}
          {downloaded && (
            <StatusRegion label="Download requested">Download requested.</StatusRegion>
          )}
        </div>
      )}
    </Dialog>
  );
}

export function DocumentExportDialog({
  doc,
  editor,
  error,
  onRetry,
  onClose,
}: Readonly<{
  doc: DocumentDetail;
  editor: EditorState | undefined;
  error: unknown;
  onRetry: () => void;
  onClose: () => void;
}>) {
  if (editor) return <ExportForm doc={doc} editor={editor} onClose={onClose} />;
  return (
    <Dialog open title="Export document" onOpenChange={onClose} size="lg">
      {error ? (
        <Banner tone="error" action={<Button onClick={onRetry}>Retry</Button>}>
          {describeError(error)}
        </Banner>
      ) : (
        <StatusRegion label="Loading document versions">Loading document versions…</StatusRegion>
      )}
    </Dialog>
  );
}
