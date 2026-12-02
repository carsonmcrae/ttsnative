// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Add basic formatting without leaving the chapter editor.
 * Scope: Markdown edits, selection restoration and the existing chapter length limit.
 * Does NOT belong: Saving chapters, rendering Markdown or changing manuscript structure.
 */
import { Bold, Heading2, Italic, List } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Textarea } from '@/components/ui/Field';
import { CHAPTER_TEXT_LIMIT } from './manuscriptData';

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

export function ChapterTextField({
  value,
  disabled,
  onChange,
}: Readonly<{ value: string; disabled?: boolean; onChange: (text: string) => void }>) {
  const field = useRef<HTMLTextAreaElement>(null);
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

  function formatSelection(format: Format) {
    const textarea = field.current!;
    const { value: source, selectionStart, selectionEnd, selectionDirection } = textarea;
    const edit = format.inline
      ? inlineEdit(source, selectionStart, selectionEnd, format.marker)
      : lineEdit(source, selectionStart, selectionEnd, format);
    textarea.focus({ preventScroll: true });
    if (edit.text.length > CHAPTER_TEXT_LIMIT) {
      setLimitedValue(value);
      return;
    }
    if (edit.text === source) return;
    setLimitedValue(null);
    pendingEdit.current = { ...edit, direction: selectionDirection };
    onChange(edit.text);
  }

  return (
    <Field
      label="Chapter text"
      hint={
        <span role="status">
          {limitedValue === value
            ? 'Remove some text before adding formatting to this chapter.'
            : 'Plain text and Markdown are supported.'}
        </span>
      }
    >
      {({ id, describedBy }) => (
        <>
          <div role="group" aria-label="Chapter formatting" className="flex flex-wrap gap-1">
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
          </div>
          <Textarea
            ref={field}
            id={id}
            aria-describedby={describedBy}
            rows={16}
            maxLength={CHAPTER_TEXT_LIMIT}
            className="min-h-64 resize-y font-serif text-base"
            value={value}
            disabled={disabled}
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
