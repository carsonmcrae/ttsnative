// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Queue separate MP3 or M4B exports for documents selected in the library.
 * Scope: Per-book narration, output and section choices, and a per-document result when the
 *   existing export endpoint accepts, refuses or cannot confirm a request.
 * Does NOT belong: Export generation, persistence, or actions on accepted jobs (ExportsPage).
 */
import { FileAudio } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError, describeError } from '@/api/client';
import { useStartExport } from '@/api/exportQueries';
import { usePreferences, useVoices } from '@/api/queries';
import type { DocumentSummary, Preferences } from '@/api/types';
import { Button, buttonClasses } from '@/components/ui/Button';
import { closeOnly, Dialog } from '@/components/ui/Dialog';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
import { FORMATS } from '@/features/exports/exportText';
import { reportError, type ErrorReport } from '@/lib/errorReports';
import { announceBatch } from '@/lib/operationSounds';
import { BATCH_FORMATS, BatchBookOptions } from './BatchBookOptions';
import type { BatchFormat, BookOptions } from './BatchBookOptions';

const MAX_DOCUMENTS = 10; // The server admits one running export and up to nine waiting jobs.
type Outcome = { kind: 'added' | 'refused' | 'unconfirmed'; message: string; report?: ErrorReport };
type Document = Pick<DocumentSummary, 'id' | 'title'> &
  Partial<Pick<DocumentSummary, 'progress' | 'sectionCount'>>;
const UNCONFIRMED_CODES = new Set(['network_error', 'internal_error', 'http_error']);

function failedRequest(error: unknown): Outcome {
  if (error instanceof ApiError && !UNCONFIRMED_CODES.has(error.code)) {
    return {
      kind: 'refused',
      message: describeError(error),
      ...(error.status >= 500 ? { report: reportError(error, 'mutation') } : {}),
    };
  }
  return {
    kind: 'unconfirmed',
    message: 'Could not confirm. Check Exports before trying again.',
    report: reportError(error, 'mutation'),
  };
}

export function BatchExportDialog({
  documents,
  onClose,
}: Readonly<{ documents: readonly Document[]; onClose: () => void }>) {
  const preferences = usePreferences();
  const settings = preferences.data;
  const start = useStartExport();
  const voices = useVoices();
  const ready = voices.data?.filter(({ available }) => available) ?? [];
  const [options, setOptions] = useState<ReadonlyMap<string, BookOptions>>(new Map());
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
  const invalidPace = remaining.some(({ id }) => {
    const pace = options.get(id)?.pace;
    return pace !== undefined && (!Number.isFinite(pace) || pace < 0.5 || pace > 2);
  });

  const queue = async ({ defaultVoiceId, pace }: Preferences) => {
    if (starting.current) return;
    starting.current = true;
    setBusy(true);
    let accepted = 0;
    try {
      for (const { id, progress } of remaining) {
        const chosen = options.get(id);
        const priorVoice = ready.find(({ id: voiceId }) => voiceId === progress?.voiceId);
        let result: Outcome;
        try {
          await start.mutateAsync({
            documentId: id,
            voiceId: chosen?.voiceId ?? priorVoice?.id ?? defaultVoiceId,
            pace: chosen?.pace ?? pace,
            format: chosen?.format ?? format,
            ...(chosen?.firstSection === undefined ? {} : { firstSection: chosen.firstSection }),
            ...(chosen?.lastSection === undefined ? {} : { lastSection: chosen.lastSection }),
            layout: 'single',
            captions: false,
            useCover: true,
          });
          result = { kind: 'added', message: 'Added to Exports' };
          accepted += 1;
        } catch (error) {
          result = failedRequest(error);
        }
        setOutcomes((previous) => new Map(previous).set(id, result));
      }
      announceBatch(accepted, remaining.length, 'started');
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
      size="xl"
      description="Queue each book separately. Customize a book’s voice, format, pace, or section range."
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
            disabled={overLimit || invalidPace || remaining.length === 0 || !settings}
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
              {BATCH_FORMATS.map((value) => (
                <option key={value} value={value}>
                  {FORMATS[value].label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {invalidPace ? (
          <Banner tone="warning">Choose a speaking pace from 0.5× to 2×.</Banner>
        ) : null}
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
            <li key={document.id} className="flex flex-col gap-1 py-2">
              <div className="flex flex-wrap justify-between gap-x-4">
                <span className="min-w-0 font-medium break-words">{document.title}</span>
                <span className="text-sm text-muted">
                  {outcomes.get(document.id)?.message ?? 'Ready to queue'}
                </span>
              </div>
              {outcomes.get(document.id)?.report ? (
                <ErrorReference report={outcomes.get(document.id)?.report} />
              ) : null}
              <BatchBookOptions
                title={document.title}
                sections={document.sectionCount ?? 1}
                choices={ready}
                value={options.get(document.id) ?? {}}
                disabled={busy || !remaining.includes(document)}
                onChange={(value) =>
                  setOptions((current) => new Map(current).set(document.id, value))
                }
              />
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
