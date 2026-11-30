// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Let readers teach TTSNative additional dialogue tags from their own writing.
 * Scope: Edit and browse a local vocabulary of literal words and short phrases.
 * Does NOT belong: Parsing dialogue or assigning a character to a sentence.
 */
import { Pencil, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { describeError } from '@/api/client';
import { type DialogueTagChange, useDialogueTags, useSaveDialogueTags } from '@/api/stylingQueries';
import { Button, IconButton } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Textarea } from '@/components/ui/Field';
import { Section } from '@/components/ui/Layout';
import { SearchableRuleList } from '@/components/ui/SearchableRuleList';
import { usePlayer } from '@/features/player/PlayerProvider';

function ClearTags({
  count,
  disabled,
  onClear,
}: Readonly<{
  count: number;
  disabled: boolean;
  onClear: () => void;
}>) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button
        size="sm"
        variant="ghost"
        disabled={disabled || count === 0}
        onClick={() => setOpen(true)}
      >
        Clear custom dialogue tags…
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Clear custom dialogue tags?"
        description={`Remove all custom dialogue tags (${count}) from the shared library. Built-in tags stay available.`}
        confirmLabel="Clear custom dialogue tags"
        onConfirm={() => {
          setOpen(false);
          onClear();
        }}
      />
    </div>
  );
}

function TagEditor({ tags, selectedTag }: Readonly<{ tags: string[]; selectedTag: string }>) {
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

  function persist(edit: DialogueTagChange) {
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
        initialSearch={selectedTag}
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
      <ClearTags
        count={tags.length}
        disabled={save.isPending || dirty}
        onClear={() => persist({ action: 'clear' })}
      />
    </div>
  );
}

export function DialogueSection() {
  const query = useDialogueTags();
  const [params] = useSearchParams();
  const selectedTag = params.get('tag') ?? '';
  return (
    <Section
      id="dialogue"
      title="Dialogue recognition"
      description={
        <>
          Help TTSNative recognize the expressions you use to attribute quoted speech.{' '}
          <Link to="/help/dialogue-tags" className="font-medium text-accent-text hover:underline">
            Learn about dialogue tags
          </Link>
        </>
      }
    >
      {query.isPending ? <StatusRegion>Loading dialogue tags…</StatusRegion> : null}
      {query.isError ? <Banner tone="error">{describeError(query.error)}</Banner> : null}
      {query.isSuccess ? (
        <TagEditor key={selectedTag} tags={query.data.tags ?? []} selectedTag={selectedTag} />
      ) : null}
    </Section>
  );
}
