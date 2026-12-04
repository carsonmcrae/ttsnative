// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Control whether marked page details stay in a document's narration.
 * Scope: Per-book defaults, exact page-edge phrases, and feedback on saved matches.
 * Does NOT belong: Altering document text, detecting layout, or manual passage exclusions.
 */
import { useId, useState } from 'react';
import {
  type PageCleanupSettings,
  usePageCleanup,
  useSavePageCleanup,
} from '@/api/pageCleanupQueries';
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
const PDF_LABELS = {
  title: 'PDF page cleanup',
  checkbox: 'Skip running headers, footers, and page numbers',
  submit: 'Save PDF cleanup settings',
  status: 'PDF cleanup status',
  noPhrases: 'This PDF has no saved page-edge layout. ',
};
const PAGE_LABELS = {
  title: 'Headers and footers',
  checkbox: 'Skip headers, footers, and page numbers',
  submit: 'Save header and footer settings',
  status: 'Header and footer status',
  noPhrases: '',
};

type ChangeHandler = (styles: DocumentStyles | undefined) => void;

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

function PageCleanupForm({
  documentId,
  labels,
  hint,
  onChanged,
  settings,
}: Readonly<{
  documentId: string;
  labels: typeof PAGE_LABELS;
  hint: string;
  onChanged: ChangeHandler;
  settings: PageCleanupSettings;
}>) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const save = useSavePageCleanup(documentId, onChanged);
  const savedPhrases = settings.phrases;
  const savedText = savedPhrases.join('\n');
  const current = draft ?? { enabled: settings.enabled, text: savedText };
  const phrases = settings.canMatchPhrases ? phraseList(current.text) : savedPhrases;
  const error = phraseError(phrases);
  const changed = current.enabled !== settings.enabled || phrases.join('\n') !== savedText;

  const change = (next: Draft) => {
    save.reset();
    setDraft(next);
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (changed && !error && !save.isPending) {
          save.mutate({ enabled: current.enabled, phrases }, { onSuccess: () => setDraft(null) });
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
          {labels.checkbox}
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
            {labels.noPhrases}
            To skip other text, select it and choose <strong>Ignore in narration</strong>.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button
            type="submit"
            size="sm"
            disabled={!changed || Boolean(error)}
            loading={save.isPending}
          >
            {labels.submit}
          </Button>
          <StatusRegion label={labels.status} className="text-xs text-muted">
            {save.isSuccess ? 'Saved. ' : null}
            {settings.enabled
              ? `${settings.detectedCount} automatically detected.`
              : 'Page cleanup is off.'}
            {settings.enabled && settings.canMatchPhrases
              ? ` ${settings.matchedCount} additional matches.`
              : null}
          </StatusRegion>
        </div>
        {save.isError ? <FailureBanner error={save.error} /> : null}
      </fieldset>
    </form>
  );
}

export function PageCleanup({
  documentId,
  pdf,
  onChanged,
}: Readonly<{ documentId: string; pdf: boolean; onChanged: ChangeHandler }>) {
  const title = useId();
  const hint = useId();
  const query = usePageCleanup(documentId);
  const settings = query.data;
  if ((settings && !settings.available) || (!pdf && query.isPending)) return null;
  const labels = pdf ? PDF_LABELS : PAGE_LABELS;

  return (
    <section aria-labelledby={title} className="my-4 space-y-3 border-t border-line pt-4">
      <h2 id={title} className="font-semibold">
        {labels.title}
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
        <PageCleanupForm
          documentId={documentId}
          hint={hint}
          labels={labels}
          onChanged={onChanged}
          settings={settings}
        />
      ) : null}
    </section>
  );
}
