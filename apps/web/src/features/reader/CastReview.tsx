// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Review and correct dialogue across a manuscript.
 * Scope: Search, chapter and speaker filters, exact-sentence review, surrounding text, auditioning
 *   the saved reading plan, and undo or redo of manual corrections made during this review.
 * Does NOT belong: Speaker inference, voice assignment, or cast presets.
 */
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { describeError, prepareAudio } from '@/api/client';
import {
  isStaleCastCorrection,
  useCastReview,
  useCharacters,
  useCorrectSpeaker,
} from '@/api/stylingQueries';
import type { CastReviewLine, SectionOut } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { closeOnly, Dialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
import { useClipPlayer } from '@/features/studio/useClipPlayer';
import { type CastFilters, CastReviewFilters, ReviewPagination } from './CastReviewFilters';

const sources: Record<CastReviewLine['source'], string> = {
  detected: 'Detected',
  manual: 'Manual',
  preset: 'Included book cast',
  unassigned: 'Unassigned',
};

const evidenceLabels = new Map([
  ['speech_tag', 'Direct speech tag'],
  ['quote_continuation', 'Continued quotation'],
  ['nearby_action', 'Nearby action'],
  ['adjacent_dialogue', 'Adjacent dialogue'],
  ['pronoun', 'Pronoun reference'],
  ['conflicting_tags', 'Conflicting attribution'],
]);

const HISTORY_LIMIT = 50;
type Speaker = string | null;
type Quote = NonNullable<CastReviewLine['quotes']>[number];
type CorrectionTarget = Readonly<{ index: number; quote?: Pick<Quote, 'start' | 'end' | 'text'> }>;
type Correction = Readonly<{ target: CorrectionTarget; before: Speaker; after: Speaker }>;
type History = Readonly<{ undo: Correction[]; redo: Correction[] }>;
type Section = Pick<SectionOut, 'index' | 'title'>;
type ReviewPosition = Readonly<{ index: number; url: string }>;
type Jump = (segment: number, section: number) => void;

function manualSpeaker(line: CastReviewLine): Speaker {
  return line.source === 'manual' ? (line.speaker ?? '') : null;
}

function useCorrections(documentId: string, onChanged: () => void, beforeSave: () => void) {
  const mutation = useCorrectSpeaker(documentId);
  const [history, setHistory] = useState<History>({ undo: [], redo: [] });
  const save = (
    target: CorrectionTarget,
    speaker: Speaker,
    expectedSpeaker: Speaker,
    update: (previous: History) => History,
  ) => {
    beforeSave();
    mutation.mutate(
      { ...target, speaker, expectedSpeaker },
      {
        onSuccess: () => {
          setHistory(update);
          onChanged();
        },
        onError: (error) => {
          if (isStaleCastCorrection(error)) {
            setHistory({ undo: [], redo: [] });
          }
        },
      },
    );
  };

  const edit = (target: CorrectionTarget, before: Speaker, after: Speaker) => {
    save(target, after, before, (previous) => ({
      undo: [...previous.undo, { target, before, after }].slice(-HISTORY_LIMIT),
      redo: [],
    }));
  };
  const undo = history.undo.at(-1);
  const redo = history.redo.at(-1);
  return {
    edit,
    undo: undo
      ? () =>
          save(undo.target, undo.before, undo.after, (previous) => ({
            undo: previous.undo.slice(0, -1),
            redo: [...previous.redo, undo],
          }))
      : undefined,
    redo: redo
      ? () =>
          save(redo.target, redo.after, redo.before, (previous) => ({
            undo: [...previous.undo, redo],
            redo: previous.redo.slice(0, -1),
          }))
      : undefined,
    busy: mutation.isPending,
    error: mutation.error,
  };
}

function useReviewPreview(
  documentId: string,
  voiceId: string,
  pace: number,
  onPreview: () => void,
) {
  const player = useClipPlayer();
  const request = useRef<AbortController | null>(null);
  const [clip, setClip] = useState<ReviewPosition | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const preview = useMutation({
    mutationFn: async (index: number): Promise<ReviewPosition> => {
      const controller = new AbortController();
      request.current = controller;
      const { url } = await prepareAudio(`/api/documents/${documentId}/segments/${index}/audio`, {
        query: { voice: voiceId, pace },
        signal: controller.signal,
      });
      return { index, url };
    },
  });
  const active = player.playing === clip?.url ? clip : null;
  return {
    play: (index: number) => {
      onPreview();
      preview.mutate(index, {
        onSuccess: (prepared) => {
          setClip(prepared);
          if (prepared.url !== player.playing) player.toggle(prepared.url);
        },
      });
    },
    stop: () => {
      if (active) player.toggle(active.url);
    },
    active: active?.index,
    busy: preview.isPending,
    pending: preview.isPending ? preview.variables : undefined,
    error: preview.error,
  };
}

function SpeakerChoice({
  label,
  hint,
  automaticLabel = 'Automatic attribution',
  names,
  manual,
  busy,
  onChange,
}: Readonly<{
  label: string;
  hint?: string | undefined;
  automaticLabel?: string;
  names: readonly (string | null | undefined)[];
  manual: Speaker;
  busy: boolean;
  onChange: (speaker: Speaker) => void;
}>) {
  const options = new Set(names.filter(Boolean));
  return (
    <Field label={label} hint={hint}>
      {({ id, describedBy }) => (
        <Select
          id={id}
          aria-describedby={describedBy}
          value={manual === null ? 'automatic' : `name:${manual}`}
          disabled={busy}
          onChange={(event) => {
            const value = event.target.value;
            onChange(value === 'automatic' ? null : value.slice(5));
          }}
        >
          <option value="automatic">{automaticLabel}</option>
          <option value="name:">Use dialogue voice</option>
          {[...options].map((name) => (
            <option key={name} value={`name:${name}`}>
              {name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function ReviewLine({
  line,
  names,
  correction,
  preview,
  onJump,
}: Readonly<{
  line: CastReviewLine;
  names: readonly string[];
  correction: ReturnType<typeof useCorrections>;
  preview: ReturnType<typeof useReviewPreview>;
  onJump?: Jump | undefined;
}>) {
  const detected = line.detectedSpeakers ?? [];
  const multipleSpeakers = line.source === 'detected' && detected.length > 1;
  const owner = multipleSpeakers ? detected.join(', ') : line.speaker;
  const evidence = line.evidence ? evidenceLabels.get(line.evidence) : undefined;
  const options = [...names, ...detected, line.speaker, line.suggestedSpeaker];
  const indexLabel = `sentence ${line.index + 1}`;
  const manual = manualSpeaker(line);
  const quotes = line.quotes ?? [];
  const inherited = manual !== null;
  let sentenceHint = multipleSpeakers
    ? 'Choosing one speaker here applies to all quotes in this sentence.'
    : undefined;
  if (quotes.length > 0) sentenceHint = 'Applies to quotes that have no individual correction.';
  const busy = correction.busy || preview.busy;
  return (
    <li className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line p-3">
      <p className="text-xs text-muted">
        {line.sectionTitle ? `${line.sectionTitle} · ` : null}
        {sources[line.source]}
        {owner ? ` · ${owner}` : null}
        {evidence ? ` · ${evidence}` : null}
        {line.suggestedSpeaker && line.source === 'unassigned'
          ? ` · Nearby clue: ${line.suggestedSpeaker}`
          : null}
      </p>
      {line.before ? <p className="text-xs break-words text-muted">{line.before}</p> : null}
      <blockquote className="text-sm break-words">{line.text}</blockquote>
      {line.after ? <p className="text-xs break-words text-muted">{line.after}</p> : null}
      {quotes.map(({ start, end, text, speaker, manualSpeaker: current, source }, position) => (
        <div key={start} className="flex flex-col gap-1.5 border-s-2 border-line-strong ps-3">
          <p className="text-sm break-words">{text}</p>
          <p className="text-xs text-muted">
            {inherited && current === null ? 'Sentence attribution' : sources[source]}
            {speaker ? ` · ${speaker}` : null}
          </p>
          <SpeakerChoice
            label={`Speaker for quote ${position + 1} of ${indexLabel}`}
            automaticLabel={inherited ? 'Use sentence attribution' : 'Automatic attribution'}
            names={[...options, speaker]}
            manual={current}
            busy={busy}
            onChange={(after) =>
              correction.edit({ index: line.index, quote: { start, end, text } }, current, after)
            }
          />
        </div>
      ))}
      {quotes.length === 0 || inherited ? (
        <SpeakerChoice
          label={`Speaker for ${indexLabel}`}
          hint={sentenceHint}
          names={options}
          manual={manual}
          busy={busy}
          onChange={(after) => correction.edit({ index: line.index }, manual, after)}
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          aria-label={`Preview ${indexLabel}`}
          onClick={() => preview.play(line.index)}
          loading={preview.pending === line.index}
          disabled={busy || preview.active === line.index}
        >
          Preview
        </Button>
        <JumpToReviewLine line={line} onJump={onJump} />
      </div>
    </li>
  );
}

function JumpToReviewLine({
  line,
  onJump,
}: Readonly<{ line: CastReviewLine; onJump: Jump | undefined }>) {
  const { index, sectionIndex } = line;
  if (!onJump || typeof sectionIndex !== 'number') return null;
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label={`Show sentence ${index + 1} in reader`}
      onClick={() => onJump(index, sectionIndex)}
    >
      Show in reader
    </Button>
  );
}

function ReviewActions({
  correction,
  preview,
}: Readonly<{
  correction: ReturnType<typeof useCorrections>;
  preview: ReturnType<typeof useReviewPreview>;
}>) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        disabled={!correction.undo || correction.busy || preview.busy}
        onClick={correction.undo}
      >
        Undo correction
      </Button>
      <Button
        size="sm"
        disabled={!correction.redo || correction.busy || preview.busy}
        onClick={correction.redo}
      >
        Redo correction
      </Button>
      {typeof preview.active === 'number' ? (
        <Button size="sm" onClick={preview.stop}>
          Stop preview
        </Button>
      ) : null}
    </div>
  );
}

interface ReviewProps {
  documentId: string;
  voiceId: string;
  pace: number;
  onChanged: () => void;
  onPreview: () => void;
}

interface ReviewPaging {
  offset: number;
  onOffset: (offset: number) => void;
}

function ReviewResults({
  review,
  documentId,
  voiceId,
  pace,
  onChanged,
  onPreview,
  onJump,
  paging,
}: Readonly<
  ReviewProps & {
    review: ReturnType<typeof useCastReview>;
    onJump?: Jump;
    paging?: ReviewPaging;
  }
>) {
  const characters = useCharacters(documentId);
  const preview = useReviewPreview(documentId, voiceId, pace, onPreview);
  const correction = useCorrections(documentId, onChanged, preview.stop);
  const names = (characters.data ?? []).map(({ name }) => name);
  const result = review.data;

  return (
    <>
      <ReviewActions correction={correction} preview={preview} />
      {review.isPending ? <StatusRegion>Loading dialogue…</StatusRegion> : null}
      {review.isError ? <Banner tone="error">{describeError(review.error)}</Banner> : null}
      {correction.error ? <Banner tone="error">{describeError(correction.error)}</Banner> : null}
      {preview.error ? <Banner tone="error">{describeError(preview.error)}</Banner> : null}
      {result?.lines.length === 0 ? (
        <StatusRegion>
          {paging
            ? 'No matching dialogue on this page.'
            : 'No quoted dialogue was detected in this sentence. You can still change how the whole sentence is read with Voice & effect.'}
        </StatusRegion>
      ) : null}
      {result?.lines.length ? (
        <>
          {paging ? (
            <StatusRegion>
              Showing {paging.offset + 1}–{paging.offset + result.lines.length} of {result.total}{' '}
              dialogue lines.
            </StatusRegion>
          ) : null}
          <ul className="flex flex-col gap-2">
            {result.lines.map((line) => (
              <ReviewLine
                key={line.index}
                line={line}
                names={names}
                correction={correction}
                preview={preview}
                onJump={onJump}
              />
            ))}
          </ul>
        </>
      ) : null}
      {result && paging ? (
        <ReviewPagination
          {...paging}
          pageSize={result.pageSize}
          total={result.total}
          busy={correction.busy}
        />
      ) : null}
    </>
  );
}

export function PassageSpeakerDialog({
  index,
  onClose,
  onCloseAutoFocus,
  ...props
}: Readonly<
  ReviewProps & {
    index: number;
    onClose: () => void;
    onCloseAutoFocus: (event: Event) => void;
  }
>) {
  const review = useCastReview(props.documentId, { offset: 0, unassigned: false, q: '', index });
  return (
    <Dialog
      open
      onOpenChange={closeOnly(onClose)}
      onCloseAutoFocus={onCloseAutoFocus}
      title="Correct speaker"
      description="Choose who speaks each quote in this sentence. The change applies to this document’s playback and new exports."
    >
      <div className="flex flex-col gap-3">
        <ReviewResults review={review} {...props} />
      </div>
    </Dialog>
  );
}

export function CastReview({
  documentId,
  sections,
  onJump,
  ...props
}: Readonly<
  ReviewProps & {
    sections: readonly Section[];
    onJump: Jump;
  }
>) {
  const [offset, setOffset] = useState(0);
  const [filters, setFilters] = useState<CastFilters>({
    q: '',
    unassigned: false,
    section: undefined,
  });
  const review = useCastReview(documentId, { offset, ...filters });

  return (
    <section aria-label="Review dialogue" className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        Choose a speaker for a quote to correct playback and new exports. You can also clear each
        correction in the same menu.
      </p>
      <CastReviewFilters
        sections={sections}
        filters={filters}
        onChange={(next) => {
          setFilters(next);
          setOffset(0);
        }}
      />
      <ReviewResults
        review={review}
        documentId={documentId}
        onJump={onJump}
        paging={{ offset, onOffset: setOffset }}
        {...props}
      />
    </section>
  );
}
