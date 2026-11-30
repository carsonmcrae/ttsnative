// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Let readers teach TTSNative additional dialogue tags from their own writing.
 * Scope: Edit and browse a local vocabulary of literal words and short phrases.
 * Does NOT belong: Parsing dialogue or assigning a character to a sentence.
 */
import { Pencil, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { describeError } from '@/api/client';
import { useDialogueTags, useSaveDialogueTags } from '@/api/stylingQueries';
import type { DialogueTagEdit } from '@/api/types';
import { Button, IconButton } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Textarea } from '@/components/ui/Field';
import { Section } from '@/components/ui/Layout';
import { SearchableRuleList } from '@/components/ui/SearchableRuleList';
import { usePlayer } from '@/features/player/PlayerProvider';

function TagEditor({ tags }: Readonly<{ tags: string[] }>) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const added = draft
    .split(/[\n,]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
  const dirty = draft !== (editing ?? '');
  const save = useSaveDialogueTags();
  const { controller } = usePlayer();

  function persist(edit: DialogueTagEdit) {
    save.mutate(edit, {
      onSuccess: () => {
        if (edit.action !== 'remove' || edit.tag === editing) {
          setDraft('');
          setEditing(null);
        }
        void controller.refreshAudio();
      },
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          persist(
            editing
              ? { action: 'replace', tag: editing, tags: added }
              : { action: 'add', tags: added },
          );
        }}
      >
        <Field
          label={editing ? 'Edit dialogue tag' : 'Extra dialogue tags'}
          hint="Use one word or short phrase per line. Enter each form you use, such as confides softly and confided softly."
        >
          {({ id, describedBy }) => (
            <Textarea
              ref={editor}
              id={id}
              aria-describedby={describedBy}
              rows={3}
              maxLength={2688}
              value={draft}
              disabled={save.isPending}
              onChange={(event) => {
                save.reset();
                setDraft(event.target.value);
              }}
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            variant="primary"
            loading={save.isPending}
            disabled={!added.length || !dirty}
          >
            {editing ? 'Save changes' : 'Save dialogue tags'}
          </Button>
          {editing || dirty ? (
            <Button
              disabled={save.isPending}
              onClick={() => {
                setDraft('');
                setEditing(null);
              }}
            >
              Cancel
            </Button>
          ) : null}
        </div>
        {save.isSuccess ? <StatusRegion>Dialogue tags saved.</StatusRegion> : null}
        {save.isError ? <Banner tone="error">{describeError(save.error)}</Banner> : null}
      </form>
      <SearchableRuleList
        title="Saved dialogue tags"
        searchLabel="Search dialogue tags"
        items={tags}
        searchText={(tag) => tag}
        empty="No custom dialogue tags yet."
        renderRow={(tag) => (
          <li
            key={tag}
            className="flex items-center gap-3 border-b border-line py-2 text-sm last:border-b-0"
          >
            <span className="min-w-0 flex-1 font-medium wrap-break-word">{tag}</span>
            <IconButton
              size="sm"
              label={'Change ' + tag}
              icon={<Pencil size={15} />}
              disabled={save.isPending || dirty}
              onClick={() => {
                save.reset();
                setDraft(tag);
                setEditing(tag);
                editor.current?.focus();
              }}
            />
            <IconButton
              size="sm"
              label={'Remove ' + tag}
              icon={<Trash2 size={15} />}
              disabled={save.isPending}
              onClick={() => persist({ action: 'remove', tag })}
            />
          </li>
        )}
      />
    </div>
  );
}

export function DialogueSection() {
  const query = useDialogueTags();
  return (
    <Section
      id="dialogue"
      title="Dialogue recognition"
      description="Help TTSNative recognize the expressions you use to attribute quoted speech."
    >
      {query.isPending ? <StatusRegion>Loading dialogue tags…</StatusRegion> : null}
      {query.isError ? <Banner tone="error">{describeError(query.error)}</Banner> : null}
      {query.isSuccess ? <TagEditor tags={query.data.tags ?? []} /> : null}
    </Section>
  );
}
