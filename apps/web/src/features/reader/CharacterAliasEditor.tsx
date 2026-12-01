// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give a character alternate names that an author uses in dialogue tags.
 * Scope: A document-scoped list, editable without replacing other characters or manual corrections.
 * Does NOT belong: Automatic detection or choosing the character's voice.
 */
import { useState } from 'react';
import { describeError } from '@/api/client';
import { useUpdateCharacterAliases } from '@/api/stylingQueries';
import type { Character } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Banner } from '@/components/ui/Feedback';
import { Field, Textarea } from '@/components/ui/Field';

export function CharacterAliasEditor({
  documentId,
  character,
  onChanged,
}: Readonly<{ documentId: string; character: Character; onChanged: () => void }>) {
  const save = useUpdateCharacterAliases(documentId);
  const [draft, setDraft] = useState<string | null>(null);
  const saved = (character.aliases ?? []).join('\n');
  const value = draft ?? saved;
  return (
    <details className="text-sm">
      <summary className="w-fit cursor-pointer py-2 text-muted">
        Aliases for {character.name}
      </summary>
      <form
        className="flex flex-col items-start gap-2 rounded-md border border-line p-3"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(
            {
              name: character.name,
              aliases: value
                .split('\n')
                .map((name) => name.trim())
                .filter(Boolean),
            },
            {
              onSuccess: () => {
                setDraft(null);
                onChanged();
              },
            },
          );
        }}
      >
        <Field
          label={`Alternate names for ${character.name}`}
          hint="Enter one nickname or title per line. Aliases apply when the name appears in a dialogue tag. Saved casts carry them to other books."
          className="w-full"
        >
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              rows={3}
              maxLength={732}
              value={value}
              onChange={(event) => setDraft(event.target.value)}
            />
          )}
        </Field>
        <Button size="sm" type="submit" disabled={value === saved} loading={save.isPending}>
          Save aliases
        </Button>
        {save.isError ? <Banner tone="error">{describeError(save.error)}</Banner> : null}
      </form>
    </details>
  );
}
