// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Edit the title and author of the shared draft.
 * Scope: Writing Desk and Composer manuscript metadata fields.
 * Does NOT belong: Chapter metadata, publishing or autosave.
 */
import { Field, Input } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { TITLE_LIMIT, type ManuscriptWrite } from './manuscriptData';

export function ManuscriptMetadata({
  draft,
  disabled,
  onChange,
  className,
}: Readonly<{
  draft: ManuscriptWrite;
  disabled: boolean;
  onChange: (draft: ManuscriptWrite) => void;
  className: string;
}>) {
  const titleError = draft.title.trim() ? undefined : 'Enter a manuscript title.';
  return (
    <div className={cn('grid gap-4', className)}>
      <Field label="Manuscript title" error={titleError}>
        {({ id, invalid, describedBy }) => (
          <Input
            id={id}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            maxLength={TITLE_LIMIT}
            disabled={disabled}
            value={draft.title}
            onChange={(event) => onChange({ ...draft, title: event.target.value })}
          />
        )}
      </Field>
      <Field label="Author (optional)">
        {({ id }) => (
          <Input
            id={id}
            maxLength={TITLE_LIMIT}
            disabled={disabled}
            value={draft.author}
            onChange={(event) => onChange({ ...draft, author: event.target.value })}
          />
        )}
      </Field>
    </div>
  );
}
