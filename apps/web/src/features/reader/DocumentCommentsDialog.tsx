// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: View and manage personal comments from the reader and from local search.
 * Scope: Selected-text and section/paragraph forms, private search opt-in and detached notes.
 * Does NOT belong: Narration, document formatting or durable comment anchoring.
 */
import { useEffect, useRef, useState } from 'react';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { describeError } from '@/api/client';
import { useDocumentCommentChange } from '@/api/documentEditorQueries';
import type { CommentOut, SectionOut } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Checkbox, Field, Textarea } from '@/components/ui/Field';
import { PassagePicker } from './DocumentEditDialog';
import { quoteFor, type Passage, type PassageSelection } from './readerPassages';

type Mode =
  | { type: 'list' }
  | { type: 'add'; selection: PassageSelection | null }
  | { type: 'edit'; comment: CommentOut }
  | { type: 'delete'; comment: CommentOut };

const COMMENT_TITLES = {
  list: 'Document comments',
  add: 'Add a comment',
  edit: 'Edit comment',
  delete: 'Delete this comment?',
} as const;

interface CommentsProps {
  documentId: string;
  comments: readonly CommentOut[] | undefined;
  loadingError: unknown;
  retry: () => void;
  sections: readonly SectionOut[];
  section: SectionOut;
  passages: readonly Passage[];
  selection: PassageSelection | null;
  requested: string | null;
  showIndicators: boolean;
  onShowIndicators: (show: boolean) => void;
  onJump: (segment: number, section: number) => void;
  onClose: () => void;
}

function CommentFields({
  body,
  searchable,
  busy,
  onBody,
  onSearchable,
}: Readonly<{
  body: string;
  searchable: boolean;
  busy: boolean;
  onBody: (body: string) => void;
  onSearchable: (searchable: boolean) => void;
}>) {
  return (
    <>
      <Field label="Comment">
        {({ id }) => (
          <Textarea
            id={id}
            value={body}
            maxLength={8000}
            disabled={busy}
            onChange={(event) => onBody(event.target.value)}
          />
        )}
      </Field>
      <Checkbox
        checked={searchable}
        onCheckedChange={(value) => {
          if (!busy) onSearchable(value);
        }}
        label="Include this comment in local search"
      />
    </>
  );
}

function CommentCard({
  comment,
  location,
  selected,
  onJump,
  onAction,
}: Readonly<{
  comment: CommentOut;
  location: string | undefined;
  selected: boolean;
  onJump: CommentsProps['onJump'];
  onAction: (mode: Mode) => void;
}>) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!selected) return;
    heading.current?.scrollIntoView?.({ block: 'nearest' });
    heading.current?.focus();
  }, [selected]);

  const { detached, segmentIndex } = comment;
  const locationType = comment.paragraphIndex == null ? 'Section or page' : 'Paragraph';
  return (
    <li
      data-selected={selected}
      className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line p-3 data-[selected=true]:border-accent"
    >
      <h3 ref={heading} tabIndex={-1} className="text-sm font-semibold wrap-anywhere">
        {location} · {comment.quote ? 'Selected text' : locationType}
      </h3>
      {detached ? (
        <p className="text-xs text-warning">
          Detached · The original passage changed or was removed.
        </p>
      ) : null}
      {comment.quote ? (
        <blockquote className="max-h-24 overflow-y-auto rounded-r-[var(--radius-sm)] border-l-2 border-accent bg-surface-2 px-3 py-2 text-[13px] wrap-anywhere whitespace-pre-wrap text-muted">
          {comment.quote}
        </blockquote>
      ) : null}
      <p className="text-sm wrap-anywhere whitespace-pre-wrap">{comment.body}</p>
      <p className="text-xs text-muted">
        <time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString()}</time>
        {comment.updatedAt ? (
          <>
            {' '}
            · Edited{' '}
            <time dateTime={comment.updatedAt}>{new Date(comment.updatedAt).toLocaleString()}</time>
          </>
        ) : null}
        {comment.searchable ? ' · Included in local search' : null}
      </p>
      <div className="flex flex-wrap gap-1">
        {!detached && segmentIndex !== null ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onJump(segmentIndex, comment.sectionIndex)}
          >
            Go to passage
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" onClick={() => onAction({ type: 'edit', comment })}>
          Edit comment
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onAction({ type: 'delete', comment })}>
          Delete comment
        </Button>
      </div>
    </li>
  );
}

function CommentsList({
  comments,
  sections,
  requested,
  showIndicators,
  onShowIndicators,
  onJump,
  onAction,
  loadingError,
  retry,
}: Readonly<
  Pick<
    CommentsProps,
    | 'comments'
    | 'sections'
    | 'requested'
    | 'showIndicators'
    | 'onShowIndicators'
    | 'onJump'
    | 'loadingError'
    | 'retry'
  > & { onAction: (mode: Mode) => void }
>) {
  const loading = loadingError ? (
    <Banner tone="error" action={<Button onClick={retry}>Retry</Button>}>
      {describeError(loadingError)}
    </Banner>
  ) : (
    <StatusRegion label="Loading comments">Loading comments…</StatusRegion>
  );
  return (
    <>
      <div className="border-b border-line pb-3">
        <Checkbox
          checked={showIndicators}
          onCheckedChange={onShowIndicators}
          label="Show comment indicators in the reader"
        />
      </div>
      {comments ? (
        <>
          {requested && !comments.some((comment) => comment.id === requested) ? (
            <Banner tone="warning">This comment is no longer available.</Banner>
          ) : null}
          {comments.length === 0 ? (
            <p className="rounded-[var(--radius-md)] bg-surface-2 p-4 text-sm text-muted">
              No comments yet. Add one here or select a passage in the reader.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {comments.map((comment) => (
                <CommentCard
                  key={comment.id}
                  comment={comment}
                  location={sections[comment.sectionIndex]?.title}
                  selected={comment.id === requested}
                  onAction={onAction}
                  onJump={onJump}
                />
              ))}
            </ul>
          )}
        </>
      ) : (
        loading
      )}
    </>
  );
}

function CommentEditor({
  mode,
  quote,
  passages,
  paragraph,
  setParagraph,
  busy,
  body,
  searchable,
  setBody,
  setSearchable,
}: Readonly<{
  mode: Exclude<Mode, { type: 'list' }>;
  quote: string;
  passages: readonly Passage[];
  paragraph: number;
  setParagraph: (value: number) => void;
  busy: boolean;
  body: string;
  searchable: boolean;
  setBody: (value: string) => void;
  setSearchable: (value: boolean) => void;
}>) {
  if (mode.type === 'delete')
    return <p className="text-sm wrap-anywhere whitespace-pre-wrap">{mode.comment.body}</p>;
  return (
    <>
      {mode.type === 'add' &&
        (mode.selection ? (
          <blockquote className="max-h-32 overflow-y-auto rounded-r-[var(--radius-sm)] border-l-2 border-accent bg-surface-2 px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap text-muted">
            {quote}
          </blockquote>
        ) : (
          <PassagePicker
            passages={passages}
            index={paragraph}
            onChange={setParagraph}
            allowSection
            disabled={busy}
          />
        ))}
      <CommentFields
        body={body}
        searchable={searchable}
        busy={busy}
        onBody={setBody}
        onSearchable={setSearchable}
      />
    </>
  );
}

export function DocumentCommentsDialog({
  documentId,
  comments,
  loadingError,
  retry,
  sections,
  section,
  passages,
  selection,
  requested,
  showIndicators,
  onShowIndicators,
  onJump,
  onClose,
}: Readonly<CommentsProps>) {
  const [mode, setMode] = useState<Mode>(() =>
    selection ? { type: 'add', selection } : { type: 'list' },
  );
  const [body, setBody] = useState('');
  const [searchable, setSearchable] = useState(false);
  const [paragraph, setParagraph] = useState(-1);
  const change = useDocumentCommentChange(documentId);
  const busy = change.isPending;
  const quote = mode.type === 'add' && mode.selection ? quoteFor(mode.selection).quote : '';
  const quoteTooLong = Array.from(quote).length > 16_000;

  const enter = (next: Mode) => {
    change.reset();
    setMode(next);
    setBody(next.type === 'edit' ? next.comment.body : '');
    setSearchable(next.type === 'edit' && next.comment.searchable);
    setParagraph(-1);
  };
  const back = () => enter({ type: 'list' });
  const save = (mode: Exclude<Mode, { type: 'list' }>) => {
    if (mode.type === 'delete') {
      change.mutate({ mode: 'delete', id: mode.comment.id }, { onSuccess: back });
    } else if (mode.type === 'edit') {
      change.mutate(
        { mode: 'edit', id: mode.comment.id, body: { body, searchable } },
        { onSuccess: back },
      );
    } else {
      const anchor = mode.selection
        ? { paragraphIndex: mode.selection.passage.index, ...quoteFor(mode.selection) }
        : { paragraphIndex: paragraph < 0 ? null : paragraph, quote: '' };
      change.mutate(
        { mode: 'add', body: { body, searchable, sectionIndex: section.index, ...anchor } },
        { onSuccess: back },
      );
    }
  };
  return (
    <Dialog
      open
      size="lg"
      title={COMMENT_TITLES[mode.type]}
      description={mode.type === 'add' ? section.title : undefined}
      onOpenChange={() => {
        if (!busy) onClose();
      }}
      footer={
        mode.type === 'list' ? (
          <Button variant="primary" onClick={() => enter({ type: 'add', selection: null })}>
            Add comment
          </Button>
        ) : (
          <>
            <Button onClick={back} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant={mode.type === 'delete' ? 'danger' : 'primary'}
              loading={busy}
              disabled={mode.type !== 'delete' && (body.trim().length === 0 || quoteTooLong)}
              onClick={() => save(mode)}
            >
              {mode.type === 'delete' ? 'Delete comment' : 'Save comment'}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {mode.type === 'list' ? (
          <CommentsList
            comments={comments}
            sections={sections}
            requested={requested}
            showIndicators={showIndicators}
            onShowIndicators={onShowIndicators}
            onJump={(segment, target) => {
              onJump(segment, target);
              onClose();
            }}
            onAction={enter}
            loadingError={loadingError}
            retry={retry}
          />
        ) : (
          <CommentEditor
            mode={mode}
            quote={quote}
            passages={passages}
            paragraph={paragraph}
            setParagraph={setParagraph}
            busy={busy}
            body={body}
            searchable={searchable}
            setBody={setBody}
            setSearchable={setSearchable}
          />
        )}
        {change.isError ? <FailureBanner error={change.error} /> : null}
        {quoteTooLong ? (
          <Banner tone="warning">
            Select a shorter passage or comment on the whole paragraph.
          </Banner>
        ) : null}
      </div>
    </Dialog>
  );
}
