// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Let readers teach TTSNative additional dialogue tags from their own writing.
 * Scope: Edit and save a local vocabulary of literal words and short phrases.
 * Does NOT belong: Parsing dialogue or assigning a character to a sentence.
 */
import { useState } from 'react';
import { describeError } from '@/api/client';
import { useDialogueTags, useSaveDialogueTags } from '@/api/stylingQueries';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Textarea } from '@/components/ui/Field';
import { Section } from '@/components/ui/Layout';
import { usePlayer } from '@/features/player/PlayerProvider';

function TagEditor({ tags }: Readonly<{ tags: string[] }>) {
  const saved = tags.join('\n');
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? saved;
  const save = useSaveDialogueTags();
  const { controller } = usePlayer();

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(
          value
            .split(/[\n,]/)
            .map((tag) => tag.trim())
            .filter(Boolean),
          {
            onSuccess: () => {
              setDraft(null);
              void controller.refreshAudio();
            },
          },
        );
      }}
    >
      <Field
        label="Extra dialogue tags"
        hint="Use one word or short phrase per line. Enter each form you use, such as confides softly and confided softly."
      >
        {({ id, describedBy }) => (
          <Textarea
            id={id}
            aria-describedby={describedBy}
            rows={4}
            maxLength={2688}
            value={value}
            disabled={save.isPending}
            onChange={(event) => {
              save.reset();
              setDraft(event.target.value);
            }}
          />
        )}
      </Field>
      <div>
        <Button type="submit" variant="primary" loading={save.isPending} disabled={value === saved}>
          Save dialogue tags
        </Button>
      </div>
      {save.isSuccess ? <StatusRegion>Dialogue tags saved.</StatusRegion> : null}
      {save.isError ? <Banner tone="error">{describeError(save.error)}</Banner> : null}
    </form>
  );
}

export function DialogueSection() {
  const query = useDialogueTags();
  const tags = query.data?.tags ?? [];
  return (
    <Section
      id="dialogue"
      title="Dialogue recognition"
      description="Help TTSNative recognize the expressions you use to attribute quoted speech."
    >
      {query.isPending ? <StatusRegion>Loading dialogue tags…</StatusRegion> : null}
      {query.isError ? <Banner tone="error">{describeError(query.error)}</Banner> : null}
      {query.isSuccess ? <TagEditor tags={tags} /> : null}
    </Section>
  );
}
