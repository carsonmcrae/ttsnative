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
import { FailureBanner } from '@/components/ui/RecoverableError';
import { reportError } from '@/lib/errorReports';
import { Field, Select, Textarea } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { EDITOR_TAB_EXIT_HINT, editorTabMode } from '@/lib/editorTab';
import { paragraphIndentHistory } from './paragraphIndentHistory';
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
  defaultIndent?: boolean;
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
  defaultIndent = false,
  selection,
  version,
  error,
  busy,
  onSave,
  onClose,
}: Readonly<
  Pick<
    EditDialogProps,
    'section' | 'passages' | 'defaultIndent' | 'selection' | 'error' | 'busy' | 'onSave' | 'onClose'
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
  const paragraph = passage.segments[0]?.kind === 'paragraph';
  const [tabMode] = useState(editorTabMode);
  const [indentHistory] = useState(paragraphIndentHistory);
  const changeIndentation = (next: typeof indentation) => {
    if (next === indentation) return;
    const textarea = field.current;
    if (textarea && textarea === document.activeElement) {
      // Separate native typing on either side of a formatting operation without blurring.
      const { selectionStart, selectionEnd, selectionDirection } = textarea;
      const boundary = selectionStart === 0 && selectionEnd === 0 ? textarea.value.length : 0;
      textarea.setSelectionRange(boundary, boundary);
      textarea.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    }
    indentHistory.record({ before: indentation, after: next, text });
    setIndentation(next);
  };

  return (
    <Dialog
      open
      size="lg"
      title="Edit reading text"
      description={section.title}
      onOpenChange={() => {
        if (!busy) onClose();
      }}
      onEscapeKeyDown={(event) => {
        if (paragraph && field.current === document.activeElement) {
          event.preventDefault();
          tabMode.release();
        } else if (dirty) event.preventDefault();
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
          <Banner tone="error" {...(error ? { report: reportError(error, 'mutation') } : {})}>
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
            indentHistory.reset();
          }}
        />
        {paragraph ? (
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
                  changeIndentation(value === 'indent' || value === 'no-indent' ? value : null);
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
          hint={
            'Use a blank line to split this paragraph, or clear the text to remove it. Your imported file is preserved.' +
            (paragraph
              ? ' Tab indents the paragraph’s first line. Shift+Tab removes the indent. These shortcuts change the reading layout and preserve the text. ' +
                EDITOR_TAB_EXIT_HINT
              : '')
          }
        >
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              ref={field}
              value={text}
              aria-describedby={describedBy}
              className={cn(
                'min-h-40 resize-y font-serif text-base leading-relaxed',
                paragraph &&
                  (indentation === null ? defaultIndent : indentation === 'indent') &&
                  'indent-[1.5em]',
              )}
              rows={8}
              maxLength={2_000_000}
              disabled={busy}
              onBlur={tabMode.reset}
              onKeyDown={(event) => {
                if (!paragraph) return;
                const direction = tabMode.handle(event.nativeEvent);
                if (direction) {
                  changeIndentation(direction === 'indent' ? 'indent' : 'no-indent');
                  return;
                }
                const restored = indentHistory.replay(event.nativeEvent, text, indentation);
                if (restored !== undefined) setIndentation(restored);
              }}
              onChange={(event) => {
                const { inputType } = event.nativeEvent as InputEvent;
                if (inputType !== 'historyUndo' && inputType !== 'historyRedo')
                  indentHistory.dropRedo();
                setText(event.currentTarget.value);
              }}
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
        <FailureBanner
          error={props.loadingError}
          action={<Button onClick={props.onRetry}>Retry</Button>}
        />
      ) : (
        <StatusRegion label="Loading paragraph text">Loading paragraph text…</StatusRegion>
      )}
    </Dialog>
  );
}
