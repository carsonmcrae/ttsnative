// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Editing controls for the device defaults and a book's display preferences.
 * Scope: Shared, labelled typography and layout controls; the Reader uses them for book overrides.
 * Does NOT belong: Saving or resetting a preference.
 */
import { useId } from 'react';
import { Field, Select } from '@/components/ui/Field';
import { READING_LAYOUT_OPTIONS, type ReadingLayout } from '@/lib/readingText';

interface ChoiceProps<T extends string> {
  label: string;
  options: Readonly<Partial<Record<T, string>>>;
  value: T;
  onChange: (value: T) => void;
}

function choices<T extends string>(options: Readonly<Partial<Record<T, string>>>): T[] {
  return Object.keys(options) as T[];
}

function AppearanceRadios<T extends string>({
  label,
  options,
  value,
  onChange,
}: Readonly<ChoiceProps<T>>) {
  const id = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {choices(options).map((key) => (
          <label
            key={key}
            className="flex min-h-10 cursor-pointer items-center rounded-md border border-line-strong px-2.5 py-1 text-sm hover:bg-surface-2 has-checked:border-accent has-checked:bg-accent-soft has-checked:text-accent-text has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name={id}
              checked={key === value}
              onChange={() => onChange(key)}
              className="sr-only"
            />
            {options[key]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function AppearanceSelect<T extends string>({
  label,
  options,
  value,
  onChange,
}: Readonly<ChoiceProps<T>>) {
  const keys = choices(options);
  return (
    <Field label={label}>
      {({ id }) => (
        <Select
          id={id}
          value={value}
          onChange={(event) => {
            const selected = keys.find((key) => key === event.target.value);
            if (selected) onChange(selected);
          }}
        >
          {keys.map((key) => (
            <option key={key} value={key}>
              {options[key]}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

const PRIMARY = {
  size: 'Text size',
  spacing: 'Line spacing',
  typeface: 'Typeface',
  letters: 'Letter and word spacing',
} as const;
const ADVANCED = {
  weight: 'Font weight',
  column: 'Reading width',
  alignment: 'Text alignment',
  margins: 'Page margins',
  paragraphs: 'Paragraph spacing',
  headings: 'Chapter headings',
} as const;

export function ReadingAppearanceFields({
  text,
  setText,
  deviceDefaults,
}: Readonly<{
  text: ReadingLayout;
  setText: (patch: Partial<ReadingLayout>) => void;
  deviceDefaults?: boolean;
}>) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {(Object.keys(PRIMARY) as (keyof typeof PRIMARY)[]).map((name) => (
          <AppearanceRadios
            key={name}
            label={PRIMARY[name]}
            options={READING_LAYOUT_OPTIONS[name]}
            value={text[name]}
            onChange={(value) => setText({ [name]: value })}
          />
        ))}
      </div>
      <details className="rounded-md border border-line px-3">
        <summary className="cursor-pointer py-3 text-sm font-medium">
          Page and chapter layout
        </summary>
        <div className="grid gap-3 pb-3 sm:grid-cols-2">
          {(Object.keys(ADVANCED) as (keyof typeof ADVANCED)[]).map((name) => (
            <AppearanceSelect
              key={name}
              label={ADVANCED[name]}
              options={READING_LAYOUT_OPTIONS[name]}
              value={text[name]}
              onChange={(value) => setText({ [name]: value })}
            />
          ))}
          {deviceDefaults ? (
            <AppearanceSelect
              label="First-line indentation"
              options={READING_LAYOUT_OPTIONS.indent}
              value={text.indent}
              onChange={(indent) => setText({ indent })}
            />
          ) : null}
        </div>
      </details>
    </div>
  );
}
