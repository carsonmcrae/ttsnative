// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Choose visual or source editing without rewriting the current chapter.
 * Scope: The editor switch and formatting actions for the Markdown source field.
 * Does NOT belong: Saving chapters or changing manuscript structure.
 */
import { Bold, CodeXml, Heading2, Italic, List, NotebookPen } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { DictationButton, insertDictation } from '@/components/ui/DictationButton';
import { Banner } from '@/components/ui/Feedback';
import { Field, Textarea } from '@/components/ui/Field';
import { EDITOR_TAB_HINT, editorTabMode } from '@/lib/editorTab';
import { indentMarkdownTextarea } from '@/lib/markdownIndent';
import { useWritingAppearance, writingAppearanceStyle } from '@/lib/writingAppearance';
import { prepareVisualChapter } from './chapterMarkdown';
import { CHAPTER_TEXT_LIMIT } from './manuscriptData';
import type { ChapterSelection } from './manuscriptFind';
import { VisualChapter } from './VisualChapter';

type ChapterTextProps = Readonly<{
  value: string;
  disabled?: boolean | undefined;
  selection?: ChapterSelection | undefined;
  onChange: (text: string) => void;
}>;

export function ChapterTextField({ value, disabled, selection, onChange }: ChapterTextProps) {
  const [appearance] = useWritingAppearance();
  const [requestedMode, setRequestedMode] = useState<'visual' | 'source'>('visual');
  const [edited, setEdited] = useState<string | null>(null);
  const [lastSelection, setLastSelection] = useState<ChapterSelection | undefined>();
  const [openMatch, setOpenMatch] = useState<ChapterSelection | undefined>();
  if (selection !== lastSelection) {
    setLastSelection(selection);
    setOpenMatch(selection);
    if (selection) setRequestedMode('source');
  }
  const prepared = useMemo(
    () => (edited === value ? undefined : prepareVisualChapter(value)),
    [edited, value],
  );
  const visual = requestedMode === 'visual' && prepared !== null;

  return (
    <div
      className="writing-desk-text flex min-w-0 flex-col gap-2"
      data-writing-canvas={appearance.canvas}
      style={writingAppearanceStyle(appearance)}
    >
      <fieldset aria-label="Chapter editor mode" className="flex min-w-0 flex-wrap gap-1">
        <Button
          size="sm"
          variant={visual ? 'secondary' : 'ghost'}
          aria-pressed={visual}
          icon={<NotebookPen size={15} />}
          disabled={disabled || prepared === null}
          onClick={() => {
            setOpenMatch(undefined);
            setRequestedMode('visual');
          }}
        >
          Visual editor
        </Button>
        <Button
          size="sm"
          variant={visual ? 'ghost' : 'secondary'}
          aria-pressed={!visual}
          icon={<CodeXml size={15} />}
          disabled={disabled}
          onClick={() => {
            setEdited(null);
            setRequestedMode('source');
          }}
        >
          Markdown source
        </Button>
      </fieldset>
      {prepared === null ? (
        <Banner tone="info">
          This chapter uses Markdown the visual editor can’t safely convert. Edit the source to keep
          its formatting.
        </Banner>
      ) : null}
      {visual ? (
        <VisualChapter
          source={value}
          prepared={prepared}
          disabled={disabled}
          onChange={(text) => {
            setEdited(text);
            onChange(text);
          }}
        />
      ) : (
        <ChapterMarkdownField
          value={value}
          disabled={disabled}
          selection={openMatch}
          onChange={(text) => {
            setRequestedMode('source');
            onChange(text);
          }}
        />
      )}
    </div>
  );
}

const FORMATS = [
  { label: 'Bold', Icon: Bold, marker: '**', inline: true },
  { label: 'Italic', Icon: Italic, marker: '*', inline: true },
  { label: 'Heading', Icon: Heading2, marker: '## ', inline: false },
  { label: 'List', Icon: List, marker: '- ', inline: false },
] as const;

type Format = (typeof FORMATS)[number];

interface Edit {
  text: string;
  start: number;
  end: number;
}

function inlineEdit(text: string, start: number, end: number, marker: string): Edit {
  const selection = text.slice(start, end);
  const selected = selection.trim();
  const from = start + selection.indexOf(selected);
  const to = from + selected.length;
  return {
    text: text.slice(0, from) + marker + selected + marker + text.slice(to),
    start: from + marker.length,
    end: to + marker.length,
  };
}

function lineEdit(text: string, start: number, end: number, format: Format): Edit {
  const from = text.slice(0, start).lastIndexOf('\n') + 1;
  const lineEnd = text.indexOf('\n', Math.max(start, end - 1));
  const to = lineEnd === -1 ? text.length : lineEnd;
  const lines = text.slice(from, to).split('\n');
  const hasMarker =
    format.label === 'Heading' ? /^ {0,3}#{1,6}(?:[ \t]|$)/ : /^\s*(?:[-+*]|\d+[.)])[ \t]/;
  const markers = lines.map((line) =>
    hasMarker.test(line) || (lines.length > 1 && !line.trim()) ? '' : format.marker,
  );
  const changed = lines.map((line, index) => markers[index] + line).join('\n');
  return {
    text: text.slice(0, from) + changed + text.slice(to),
    start: start + markers[0]!.length,
    end: end + markers.reduce((length, marker) => length + marker.length, 0),
  };
}

export function ChapterMarkdownField({ value, disabled, selection, onChange }: ChapterTextProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [tabMode] = useState(editorTabMode);
  const pendingEdit = useRef<
    (Edit & { direction: HTMLTextAreaElement['selectionDirection'] }) | null
  >(null);
  const [limitedValue, setLimitedValue] = useState<string | null>(null);

  useLayoutEffect(() => {
    const edit = pendingEdit.current;
    pendingEdit.current = null;
    if (edit?.text === value)
      field.current?.setSelectionRange(edit.start, edit.end, edit.direction);
  }, [value]);

  useLayoutEffect(() => {
    if (!selection) return;
    const frame = requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(selection.start, selection.end);
    });
    return () => cancelAnimationFrame(frame);
  }, [selection]);

  function applyEdit(edit: Edit, direction: HTMLTextAreaElement['selectionDirection']) {
    if (edit.text.length > CHAPTER_TEXT_LIMIT) {
      setLimitedValue(value);
      return;
    }
    if (edit.text === value) return;
    setLimitedValue(null);
    pendingEdit.current = { ...edit, direction };
    onChange(edit.text);
  }

  function formatSelection(format: Format) {
    const textarea = field.current!;
    const { value: source, selectionStart, selectionEnd, selectionDirection } = textarea;
    const edit = format.inline
      ? inlineEdit(source, selectionStart, selectionEnd, format.marker)
      : lineEdit(source, selectionStart, selectionEnd, format);
    textarea.focus({ preventScroll: true });
    applyEdit(edit, selectionDirection);
  }

  return (
    <Field
      label="Chapter text"
      hint={
        <>
          {EDITOR_TAB_HINT}
          <output aria-label="Chapter length status">
            {limitedValue === value
              ? ' Remove some text before adding formatting to this chapter.'
              : ' Plain text and Markdown are supported.'}
          </output>
        </>
      }
    >
      {({ id, describedBy }) => (
        <>
          <div className="writing-chapter-tools contents">
            <fieldset aria-label="Chapter formatting" className="flex min-w-0 flex-wrap gap-1">
              {FORMATS.map((format) => (
                <Button
                  key={format.label}
                  size="sm"
                  variant="ghost"
                  icon={<format.Icon aria-hidden="true" size={15} />}
                  aria-controls={id}
                  disabled={disabled}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => formatSelection(format)}
                >
                  {format.label}
                </Button>
              ))}
            </fieldset>
            {disabled ? null : (
              <DictationButton
                controls={id}
                onText={(passage) => {
                  const { text, caret } = insertDictation(field.current!, passage);
                  applyEdit({ text, start: caret, end: caret }, 'none');
                }}
              />
            )}
          </div>
          <Textarea
            ref={field}
            id={id}
            aria-describedby={describedBy}
            rows={16}
            maxLength={CHAPTER_TEXT_LIMIT}
            className="writing-editor min-h-64 resize-y font-serif text-base"
            value={value}
            disabled={disabled}
            onBlur={tabMode.reset}
            onKeyDown={(event) => {
              const direction = tabMode.handle(event.nativeEvent);
              if (direction)
                indentMarkdownTextarea(
                  event.currentTarget,
                  direction === 'outdent',
                  onChange,
                  CHAPTER_TEXT_LIMIT,
                );
            }}
            onChange={(event) => {
              setLimitedValue(null);
              onChange(event.currentTarget.value);
            }}
          />
        </>
      )}
    </Field>
  );
}
