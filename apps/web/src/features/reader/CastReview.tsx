// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Let readers check and correct who speaks quoted dialogue.
 * Scope: Paginated dialogue, unresolved lines, optional nearby speaker clues, and a manual
 * selection that supersedes the text's detection or an included book's preset.
 * Does NOT belong: Voice assignment and cast presets (CharacterCast).
 */
import { useState } from 'react';
import { describeError } from '@/api/client';
import { useCastReview, useCharacters, useCorrectSpeaker } from '@/api/stylingQueries';
import type { CastReviewLine } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';

const sources: Record<CastReviewLine['source'], string> = {
  detected: 'Detected',
  manual: 'Manual',
  preset: 'Included book cast',
  unassigned: 'Unassigned',
};

function SpeakerChoice({
  line,
  names,
  busy,
  onSelect,
}: Readonly<{
  line: CastReviewLine;
  names: string[];
  busy: boolean;
  onSelect: (speaker: string | null) => void;
}>) {
  const options = [...new Set([...names, line.speaker, line.suggestedSpeaker].filter(Boolean))];
  return (
    <li className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line p-3">
      <blockquote className="text-sm break-words">{line.text}</blockquote>
      <p className="text-xs text-muted">
        {sources[line.source]}
        {line.speaker ? ` · ${line.speaker}` : null}
        {line.suggestedSpeaker && line.source === 'unassigned'
          ? ` · Nearby clue: ${line.suggestedSpeaker}`
          : null}
      </p>
      <Field label={`Speaker for sentence ${line.index + 1}`}>
        {({ id }) => (
          <Select
            id={id}
            value={line.source === 'manual' ? `name:${line.speaker ?? ''}` : 'automatic'}
            disabled={busy}
            onChange={(event) =>
              onSelect(event.target.value === 'automatic' ? null : event.target.value.slice(5))
            }
          >
            <option value="automatic">Automatic attribution</option>
            <option value="name:">Use dialogue voice</option>
            {options.map((name) => (
              <option key={name} value={`name:${name}`}>
                {name}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </li>
  );
}

export function CastReview({
  documentId,
  onChanged,
}: Readonly<{ documentId: string; onChanged: () => void }>) {
  const [offset, setOffset] = useState(0);
  const [unassigned, setUnassigned] = useState(false);
  const review = useCastReview(documentId, offset, unassigned);
  const characters = useCharacters(documentId);
  const correct = useCorrectSpeaker(documentId);
  const names = (characters.data ?? []).map(({ name }) => name);
  const result = review.data;
  const pageSize = result?.pageSize ?? 0;

  return (
    <section aria-label="Review dialogue" className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        Check who speaks each line. A nearby clue is a suggestion. Your corrections apply to
        playback and new exports.
      </p>
      <Field label="Show lines">
        {({ id }) => (
          <Select
            id={id}
            value={unassigned ? 'unassigned' : 'all'}
            onChange={(event) => {
              setUnassigned(event.target.value === 'unassigned');
              setOffset(0);
            }}
          >
            <option value="all">All dialogue</option>
            <option value="unassigned">Unassigned dialogue</option>
          </Select>
        )}
      </Field>
      {review.isPending ? <StatusRegion>Loading dialogue…</StatusRegion> : null}
      {review.isError ? <Banner tone="error">{describeError(review.error)}</Banner> : null}
      {correct.isError ? <Banner tone="error">{describeError(correct.error)}</Banner> : null}
      {result?.lines.length === 0 ? (
        <StatusRegion>No matching dialogue on this page.</StatusRegion>
      ) : null}
      {result?.lines.length ? (
        <ul className="flex flex-col gap-2">
          {result.lines.map((line) => (
            <SpeakerChoice
              key={line.index}
              line={line}
              names={names}
              busy={correct.isPending}
              onSelect={(speaker) =>
                correct.mutate({ index: line.index, speaker }, { onSuccess: onChanged })
              }
            />
          ))}
        </ul>
      ) : null}
      {result && (offset > 0 || offset + pageSize < result.total) ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => setOffset(Math.max(0, offset - pageSize))}
            disabled={offset === 0 || correct.isPending}
          >
            Previous page
          </Button>
          <Button
            size="sm"
            onClick={() => setOffset(offset + pageSize)}
            disabled={offset + pageSize >= result.total || correct.isPending}
          >
            Next page
          </Button>
        </div>
      ) : null}
    </section>
  );
}
