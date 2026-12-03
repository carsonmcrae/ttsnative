// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Correct a paragraph or a selected passage while retaining its original in history.
 * Scope: Paragraph picking, selected-text focus, optimistic preconditions, and save status.
 * Does NOT belong: Applying a revision to the player or exporting a document.
 */
import { useRef, useState } from 'react';
import type { EditRequest, SectionOut } from '@/api/types';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select, Textarea } from '@/components/ui/Field';
import type { Passage, PassageSelection } from './readerPassages';

export function PassagePicker({
  passages,
  index,
  onChange,
  allowSection = false,
  disabled = false,
}: Readonly<{
  passages: readonly Passage[];
  index: number;
  onChange: (index: number) => void;
  allowSection?: boolean;
  disabled?: boolean;
}>) {
  return (
    <Field label={allowSection ? 'Comment location' : 'Paragraph'} className="max-w-md min-w-0">
      {({ id }) => (
        <Select
          id={id}
          className="truncate"
          value={index}
          onChange={(event) => onChange(Number(event.target.value))}
          disabled={disabled}
        >
          {allowSection ? <option value={-1}>Entire section or page</option> : null}
          {passages.map((passage, position) => (
            <option key={passage.index} value={passage.index}>
              {position + 1}. {passage.text.slice(0, 90)}
              {passage.text.length > 90 ? '…' : ''}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

interface EditDialogProps {
  section: SectionOut;
  passages: readonly Passage[];
  selection: PassageSelection | null;
  version: number | undefined;
  loadingError: unknown;
  error: unknown;
  busy: boolean;
  onRetry: () => void;
  onSave: (request: EditRequest) => void;
  onClose: () => void;
}

function EditForm({
  section,
  passages,
  selection,
  version,
  error,
  busy,
  onSave,
  onClose,
}: Readonly<
  Pick<
    EditDialogProps,
    'section' | 'passages' | 'selection' | 'error' | 'busy' | 'onSave' | 'onClose'
  > & { version: number }
>) {
  const [expectedVersion] = useState(version);
  const [passage, setPassage] = useState(selection?.passage ?? passages[0]!);
  const [text, setText] = useState(passage.text);
  const originalIndentation = passage.segments[0]?.indentation ?? null;
  const [indentation, setIndentation] = useState(originalIndentation);
  const [copyStatus, setCopyStatus] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const stale = version !== expectedVersion;
  const changedIndentation = indentation !== originalIndentation;
  const dirty = text !== passage.text || changedIndentation;

  return (
    <Dialog
      open
      size="lg"
      title="Edit reading text"
      description={section.title}
      onOpenChange={() => {
        if (!busy) onClose();
      }}
      onOpenAutoFocus={(event) => {
        if (!selection || !field.current) return;
        event.preventDefault();
        field.current.focus();
        field.current.setSelectionRange(selection.start, selection.end);
      }}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={stale || !dirty}
            onClick={() =>
              onSave({
                expectedVersion,
                expectedText: passage.text,
                sectionIndex: section.index,
                paragraphIndex: passage.index,
                text,
                ...(changedIndentation ? { indentation } : {}),
              })
            }
          >
            Save edit
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {stale || error ? (
          <Banner tone="error">
            {stale
              ? 'The document changed. Copy any unsaved text and reopen this paragraph.'
              : describeError(error)}
            {text === passage.text ? null : (
              <div className="mt-2">
                <Button
                  size="sm"
                  onClick={() =>
                    void navigator.clipboard.writeText(text).then(
                      () => setCopyStatus('Edit copied.'),
                      () => {
                        field.current?.select();
                        setCopyStatus('Copy the selected text with your copy shortcut.');
                      },
                    )
                  }
                >
                  Copy unsaved edit
                </Button>
                <output>{copyStatus}</output>
              </div>
            )}
          </Banner>
        ) : null}
        <PassagePicker
          passages={passages}
          index={passage.index}
          disabled={busy || dirty}
          onChange={(index) => {
            const next = passages.find((item) => item.index === index);
            if (!next) return;
            setPassage(next);
            setText(next.text);
            setIndentation(next.segments[0]?.indentation ?? null);
          }}
        />
        {passage.segments[0]?.kind === 'paragraph' ? (
          <Field
            label="Paragraph indentation"
            hint="Affects the reading layout. Narration timing is set in Narration rules."
            className="max-w-md min-w-0"
          >
            {({ id, describedBy }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                value={indentation ?? ''}
                disabled={busy}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setIndentation(value === 'indent' || value === 'no-indent' ? value : null);
                }}
              >
                <option value="">Use book default</option>
                <option value="indent">Indent</option>
                <option value="no-indent">No indent</option>
              </Select>
            )}
          </Field>
        ) : null}
        <Field
          label="Reading text"
          hint="Use a blank line to split this paragraph, or clear the text to remove it. Your imported file is preserved."
        >
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              ref={field}
              value={text}
              aria-describedby={describedBy}
              className="min-h-40 resize-y font-serif text-base leading-relaxed"
              rows={8}
              maxLength={2_000_000}
              disabled={busy}
              onChange={(event) => setText(event.target.value)}
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}

export function DocumentEditDialog(props: Readonly<EditDialogProps>) {
  if (props.version !== undefined && props.passages.length > 0) {
    return <EditForm {...props} version={props.version} />;
  }
  return (
    <Dialog open title="Edit reading text" onOpenChange={props.onClose}>
      {props.loadingError ? (
        <Banner tone="error" action={<Button onClick={props.onRetry}>Retry</Button>}>
          {describeError(props.loadingError)}
        </Banner>
      ) : (
        <StatusRegion label="Loading paragraph text">Loading paragraph text…</StatusRegion>
      )}
    </Dialog>
  );
}
