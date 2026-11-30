// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Queue separate MP3 or M4B exports for documents selected in the library.
 * Scope: Whole documents, the saved reading voice and pace, and a per-document result when the
 *   existing export endpoint accepts, refuses or cannot confirm a request.
 * Does NOT belong: Export generation, persistence, or actions on accepted jobs (ExportsPage).
 */
import { FileAudio } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError, describeError } from '@/api/client';
import { useStartExport } from '@/api/exportQueries';
import { usePreferences } from '@/api/queries';
import type { DocumentSummary, Preferences } from '@/api/types';
import { Button, buttonClasses } from '@/components/ui/Button';
import { closeOnly, Dialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
import { FORMATS } from '@/features/exports/exportText';

const MAX_DOCUMENTS = 5; // At most one running export and four waiting in the shared queue.
const FORMATS_FOR_BATCH = ['mp3', 'm4b'] as const;
type BatchFormat = (typeof FORMATS_FOR_BATCH)[number];
type Outcome = { kind: 'added' | 'refused' | 'unconfirmed'; message: string };
type Document = Pick<DocumentSummary, 'id' | 'title'>;
const UNCONFIRMED_CODES = new Set(['network_error', 'internal_error', 'http_error']);

function failedRequest(error: unknown): Outcome {
  if (error instanceof ApiError && !UNCONFIRMED_CODES.has(error.code)) {
    return { kind: 'refused', message: describeError(error) };
  }
  return { kind: 'unconfirmed', message: 'Could not confirm. Check Exports before trying again.' };
}

export function BatchExportDialog({
  documents,
  onClose,
}: Readonly<{ documents: readonly Document[]; onClose: () => void }>) {
  const preferences = usePreferences();
  const settings = preferences.data;
  const start = useStartExport();
  const [format, setFormat] = useState<BatchFormat>('mp3');
  const [outcomes, setOutcomes] = useState<ReadonlyMap<string, Outcome>>(new Map());
  const [busy, setBusy] = useState(false);
  const starting = useRef(false);
  const remaining = documents.filter((document) => {
    const result = outcomes.get(document.id);
    return !result || result.kind === 'refused';
  });
  const added = [...outcomes.values()].filter((outcome) => outcome.kind === 'added').length;
  const overLimit = documents.length > MAX_DOCUMENTS;

  const queue = async ({ defaultVoiceId, pace }: Preferences) => {
    if (starting.current) return;
    starting.current = true;
    setBusy(true);
    try {
      for (const { id } of remaining) {
        let result: Outcome;
        try {
          await start.mutateAsync({
            documentId: id,
            voiceId: defaultVoiceId,
            pace,
            format,
            layout: 'single',
            captions: false,
            useCover: true,
          });
          result = { kind: 'added', message: 'Added to Exports' };
        } catch (error) {
          result = failedRequest(error);
        }
        setOutcomes((previous) => new Map(previous).set(id, result));
      }
    } finally {
      starting.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={closeOnly(() => {
        if (!busy) onClose();
      })}
      title="Export selected documents"
      description="Make a separate audio file for every selected document, using your default reading voice and pace."
      footer={
        <>
          {outcomes.size > 0 && !busy ? (
            <Link to="/exports" onClick={onClose} className={buttonClasses()}>
              View Exports
            </Link>
          ) : null}
          <Button onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button
            variant="primary"
            icon={<FileAudio size={16} />}
            loading={busy}
            disabled={overLimit || remaining.length === 0 || !settings}
            onClick={settings ? () => void queue(settings) : undefined}
          >
            {outcomes.size > 0 && remaining.length > 0 ? 'Retry unqueued' : 'Queue exports'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Format" hint={FORMATS[format].hint}>
          {({ id, describedBy }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              value={format}
              disabled={busy || outcomes.size > 0}
              onChange={(event) => setFormat(event.target.value as BatchFormat)}
            >
              {FORMATS_FOR_BATCH.map((value) => (
                <option key={value} value={value}>
                  {FORMATS[value].label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {overLimit ? (
          <Banner tone="warning">Select up to {MAX_DOCUMENTS} documents per batch.</Banner>
        ) : null}
        {preferences.isError ? (
          <Banner
            tone="error"
            title="Couldn't load your reading settings"
            action={<Button onClick={() => void preferences.refetch()}>Retry settings</Button>}
          >
            {describeError(preferences.error)}
          </Banner>
        ) : null}
        <ul aria-label="Selected documents" className="divide-y divide-line">
          {documents.map((document) => (
            <li key={document.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
              <span className="min-w-0 font-medium break-words">{document.title}</span>
              <span className="text-sm text-muted">
                {outcomes.get(document.id)?.message ?? 'Ready to queue'}
              </span>
            </li>
          ))}
        </ul>
        {outcomes.size > 0 ? (
          <StatusRegion label="Batch export progress" className="text-sm text-muted">
            {added} of {documents.length} added to Exports.
          </StatusRegion>
        ) : null}
      </div>
    </Dialog>
  );
}
