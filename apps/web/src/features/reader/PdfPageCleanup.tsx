// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Control whether page furniture stays in a PDF's narration.
 * Scope: Per-book defaults, exact page-edge phrases, and feedback on saved matches.
 * Does NOT belong: Altering PDF text, detecting layout, or manual passage exclusions.
 */
import { useId, useState } from 'react';
import { usePageCleanup, useSavePageCleanup } from '@/api/pageCleanupQueries';
import type { DocumentStyles } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Field, Textarea } from '@/components/ui/Field';
import { StatusRegion } from '@/components/ui/Feedback';
import { FailureBanner } from '@/components/ui/RecoverableError';

interface Draft {
  enabled: boolean;
  text: string;
}

const MAX_PHRASES = 10;
const MAX_PHRASE_LENGTH = 160;

function phraseList(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/\r?\n/u)
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ];
}

function phraseError(phrases: readonly string[]): string | undefined {
  if (phrases.length > MAX_PHRASES) return `Enter up to ${MAX_PHRASES} lines.`;
  if (phrases.some((phrase) => [...phrase].length > MAX_PHRASE_LENGTH)) {
    return `Keep each line to ${MAX_PHRASE_LENGTH} characters or fewer.`;
  }
  return undefined;
}

export function PdfPageCleanup({
  documentId,
  onChanged,
}: Readonly<{ documentId: string; onChanged: (styles: DocumentStyles | undefined) => void }>) {
  const title = useId();
  const hint = useId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const query = usePageCleanup(documentId);
  const save = useSavePageCleanup(documentId, onChanged);
  const settings = query.data;
  const savedPhrases = settings?.phrases ?? [];
  const savedText = savedPhrases.join('\n');
  const current = draft ?? { enabled: settings?.enabled ?? false, text: savedText };
  const phrases = settings?.canMatchPhrases ? phraseList(current.text) : savedPhrases;
  const error = phraseError(phrases);
  const changed =
    settings && (current.enabled !== settings.enabled || phrases.join('\n') !== savedText);

  const change = (next: Draft) => {
    save.reset();
    setDraft(next);
  };

  return (
    <section aria-labelledby={title} className="my-4 space-y-3 border-t border-line pt-4">
      <h2 id={title} className="font-semibold">
        PDF page cleanup
      </h2>
      <p id={hint} className="text-muted">
        These settings apply to narration and audio exports for this book. The page text stays
        visible.
      </p>
      {query.isPending ? <StatusRegion>Loading PDF page cleanup…</StatusRegion> : null}
      {query.isError ? (
        <FailureBanner
          error={query.error}
          action={
            <Button size="sm" onClick={() => void query.refetch()}>
              Retry
            </Button>
          }
        />
      ) : null}
      {settings ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (changed && !error && !save.isPending) {
              save.mutate(
                { enabled: current.enabled, phrases },
                { onSuccess: () => setDraft(null) },
              );
            }
          }}
        >
          <fieldset disabled={save.isPending} className="min-w-0 space-y-3">
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                aria-describedby={hint}
                checked={current.enabled}
                onChange={(event) => change({ ...current, enabled: event.target.checked })}
              />
              Skip running headers, footers, and page numbers
            </label>
            {settings.canMatchPhrases ? (
              <Field
                label="Additional header or footer text"
                hint="Enter one complete line per entry. TTSNative only checks page edges, so the same words in a paragraph stay in narration."
                error={error}
              >
                {({ id, describedBy, invalid }) => (
                  <Textarea
                    id={id}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    rows={3}
                    value={current.text}
                    onChange={(event) => change({ ...current, text: event.target.value })}
                  />
                )}
              </Field>
            ) : (
              <p className="text-muted">
                This PDF has no saved page-edge layout. You can change whether detected page details
                are read. For anything missed, select the text and choose{' '}
                <strong>Ignore in narration</strong>.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button
                type="submit"
                size="sm"
                disabled={!changed || Boolean(error)}
                loading={save.isPending}
              >
                Save PDF cleanup settings
              </Button>
              <StatusRegion label="PDF cleanup status" className="text-xs text-muted">
                {save.isSuccess ? 'Saved. ' : null}
                {settings.enabled
                  ? `${settings.detectedCount} automatically detected. ${settings.matchedCount} additional matches.`
                  : 'Page cleanup is off.'}
              </StatusRegion>
            </div>
            {save.isError ? <FailureBanner error={save.error} /> : null}
          </fieldset>
        </form>
      ) : null}
    </section>
  );
}
