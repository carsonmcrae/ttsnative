// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Manage the portable pronunciation dictionary.
 * Scope: File selection, backup download, a confirmed library-wide clear and status feedback.
 * Does NOT belong: File schema validation, rule scope changes and pronunciation matching.
 */
import { useRef, useState } from 'react';
import { FailureBanner } from '@/components/ui/RecoverableError';
import {
  PRONUNCIATION_DICTIONARY_URL,
  useClearPronunciationDictionary,
  useImportPronunciationDictionary,
} from '@/api/readingQueries';
import type { Pronunciation } from '@/api/types';
import { Button, buttonClasses } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog } from '@/components/ui/Dialog';
import { StatusRegion } from '@/components/ui/Feedback';
import { LargeFileWarning } from '@/components/ui/LargeFileWarning';
import { usePlayer } from '@/features/player/PlayerProvider';

export function DictionaryControls({ rules }: Readonly<{ rules: readonly Pronunciation[] }>) {
  const input = useRef<HTMLInputElement>(null);
  const [clearIds, setClearIds] = useState<string[] | null>(null);
  const importing = useImportPronunciationDictionary();
  const clear = useClearPronunciationDictionary();
  const { controller } = usePlayer();
  const libraryIds = rules.filter((rule) => !rule.documentId).map((rule) => rule.id);
  const busy = importing.isPending || clear.isPending;
  const error = importing.error ?? clear.error;

  function importFile(file: File) {
    clear.reset();
    importing.mutate(file, { onSuccess: () => void controller.refreshAudio() });
  }

  function remove(ids: string[]) {
    importing.reset();
    clear.mutate(ids, {
      onSuccess: () => void controller.refreshAudio(),
      onSettled: () => setClearIds(null),
    });
  }

  return (
    <section aria-label="Dictionary tools" className="space-y-2 border-t border-line pt-4">
      <h3 className="text-sm font-semibold">Dictionary tools</h3>
      <p className="text-sm text-muted">
        Back up rules for all documents to JSON. Import adds missing rules and skips duplicates.
      </p>
      <div className="flex flex-wrap gap-2">
        <a
          href={PRONUNCIATION_DICTIONARY_URL}
          download
          className={buttonClasses('secondary', 'sm')}
        >
          Download dictionary
        </a>
        <Button
          size="sm"
          loading={importing.isPending}
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          Import dictionary
        </Button>
        <input
          ref={input}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose pronunciation dictionary file"
          accept=".json,application/json"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) importFile(file);
          }}
        />
        <Button
          size="sm"
          variant="ghost"
          disabled={busy || libraryIds.length === 0}
          onClick={() => setClearIds(libraryIds)}
        >
          Clear library dictionary…
        </Button>
      </div>
      <LargeFileWarning bytes={importing.variables?.size} threshold={2 * 1024 * 1024} />
      {error ? <FailureBanner error={error} /> : null}
      {importing.data ? (
        <StatusRegion className="text-sm">
          Added {importing.data.added} · Skipped {importing.data.skipped}
        </StatusRegion>
      ) : null}
      {clear.isSuccess ? (
        <StatusRegion className="text-sm">Library dictionary cleared.</StatusRegion>
      ) : null}
      {clearIds ? (
        <ConfirmDialog
          open
          onOpenChange={closeOnly(() => setClearIds(null))}
          title="Clear library dictionary?"
          description={`Remove the library-wide pronunciation rules (${clearIds.length}). Rules saved for individual documents will be kept.`}
          confirmLabel="Clear library dictionary"
          busy={clear.isPending}
          onConfirm={() => remove(clearIds)}
        />
      ) : null}
    </section>
  );
}
