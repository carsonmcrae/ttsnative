// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Find and replace text within the current draft.
 * Scope: Explicit search scope, chapter results, and confirmation of bulk edits.
 * Does NOT belong: Editing copies or committing a draft revision.
 */
import { type SubmitEvent, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { Field, Input, Select } from '@/components/ui/Field';
import { CHAPTER_TEXT_LIMIT, type ManuscriptChapter } from './manuscriptData';
import { type ChapterSelection, findInManuscript, replaceManuscriptText } from './manuscriptFind';

type Scope = 'book' | 'chapter';

export function ManuscriptFindDialog({
  chapters,
  activeId,
  disabled,
  onClose,
  onOpenMatch,
  onReplace,
}: Readonly<{
  chapters: readonly ManuscriptChapter[];
  activeId: string;
  disabled: boolean;
  onClose: () => void;
  onOpenMatch: (id: string, selection: ChapterSelection) => void;
  onReplace: (chapters: ManuscriptChapter[]) => void;
}>) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [scope, setScope] = useState<Scope>('book');
  const [search, setSearch] = useState<{ query: string; scope: Scope } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const results = useMemo(() => {
    if (!search) return [];
    const selected =
      search.scope === 'book' ? chapters : chapters.filter(({ id }) => id === activeId);
    return findInManuscript(selected, search.query);
  }, [activeId, chapters, search]);
  const current = search?.query === query && search.scope === scope;
  const count = results.reduce((sum, result) => sum + result.count, 0);
  const resultLabel = count === 1 ? '1 match' : count.toLocaleString() + ' matches';
  const find = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSearch({ query, scope });
  };
  const replace = () => {
    setConfirm(false);
    const result = replaceManuscriptText(chapters, results, query, replacement);
    if (result.tooLong !== undefined) {
      setError('The replacement would make “' + result.tooLong + '” exceed the chapter limit.');
      return;
    }
    onReplace(result.chapters);
    onClose();
  };

  return (
    <>
      <Dialog
        open
        title="Find and replace"
        description="Find literal, case-sensitive text in Markdown. Opening a match shows its location in the source editor."
        onOpenChange={closeOnly(onClose)}
        size="lg"
      >
        <form className="grid gap-4" onSubmit={find}>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
            <Field label="Text to find">
              {({ id }) => (
                <Input
                  id={id}
                  value={query}
                  maxLength={200}
                  onChange={(event) => setQuery(event.currentTarget.value)}
                />
              )}
            </Field>
            <Field label="Search in">
              {({ id }) => (
                <Select
                  id={id}
                  value={scope}
                  onChange={(event) => setScope(event.currentTarget.value as Scope)}
                >
                  <option value="book">Entire manuscript</option>
                  <option value="chapter">Current chapter</option>
                </Select>
              )}
            </Field>
          </div>
          <Button type="submit" className="justify-self-start" disabled={!query}>
            Find matches
          </Button>
          {current ? (
            <section className="grid gap-2" aria-label="Search results">
              <p role="status" className="text-sm text-muted">
                {resultLabel}
              </p>
              <ul className="grid max-h-60 gap-1 overflow-y-auto">
                {results.map(({ chapter, selection, count: matches, excerpt }) => (
                  <li key={chapter.id}>
                    <button
                      type="button"
                      className="grid w-full gap-1 rounded-md border border-line p-2 text-left text-sm hover:bg-surface-2"
                      onClick={() => {
                        onOpenMatch(chapter.id, selection);
                        onClose();
                      }}
                    >
                      <span className="font-medium wrap-anywhere">{chapter.title}</span>
                      <span className="text-xs wrap-anywhere text-muted">
                        {matches.toLocaleString()} {matches === 1 ? 'match' : 'matches'} · {excerpt}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <Field label="Replace with" hint="Leave empty to remove the matched text.">
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                value={replacement}
                maxLength={CHAPTER_TEXT_LIMIT}
                onChange={(event) => setReplacement(event.currentTarget.value)}
              />
            )}
          </Field>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Button
            className="justify-self-start"
            disabled={disabled || !current || count === 0 || replacement === query}
            onClick={() => {
              setError(null);
              setConfirm(true);
            }}
          >
            Replace all matches
          </Button>
        </form>
      </Dialog>
      <ConfirmDialog
        open={confirm}
        onOpenChange={closeOnly(() => setConfirm(false))}
        title={'Replace ' + resultLabel + '?'}
        description="The changes will be applied to your current draft."
        confirmLabel="Replace matches"
        confirmDisabled={disabled || count === 0}
        destructive={false}
        onConfirm={replace}
      />
    </>
  );
}
