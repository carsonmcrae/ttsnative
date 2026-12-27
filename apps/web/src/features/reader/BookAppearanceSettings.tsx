// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give the open book an optional local typography and layout override.
 * Scope: The switch between device defaults and a book's appearance.
 * Does NOT belong: Source-document formatting or narration settings.
 */
import { Switch } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { readingLayoutDefaults, type ReadingLayout, type ReadingText } from '@/lib/readingText';
import { ReadingAppearanceFields } from './ReadingAppearanceFields';
import type { ReaderAppearance } from './useReaderAppearance';

export function BookAppearanceSettings({
  defaults,
  layout,
  onChange,
  onDefaultsChange,
}: Readonly<{
  defaults: ReadingText;
  layout: ReadingLayout | null;
  onChange: (layout: ReadingLayout | null) => void;
  onDefaultsChange?: (change: Partial<ReadingLayout>) => void;
}>) {
  return (
    <div className="mb-3 grid gap-4 rounded-md border border-line p-3">
      <Switch
        label="Customize appearance for this book"
        description={
          layout
            ? 'Uses this book’s layout on this device.'
            : 'Uses your device’s reading appearance.'
        }
        checked={layout !== null}
        onCheckedChange={(enabled) => onChange(enabled ? readingLayoutDefaults(defaults) : null)}
      />
      {layout ? (
        <ReadingAppearanceFields
          text={layout}
          setText={(change) => onChange({ ...layout, ...change })}
        />
      ) : null}
      {!layout && onDefaultsChange ? (
        <ReadingAppearanceFields text={defaults} setText={onDefaultsChange} deviceDefaults />
      ) : null}
    </div>
  );
}

export function ParagraphIndentation({
  indentation,
  label,
}: Readonly<{ indentation: ReaderAppearance['indentation']; label: string }>) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3">
      <label className="flex min-h-11 cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={indentation.enabled}
          onChange={(event) => indentation.change(event.target.checked)}
        />
        {label}
      </label>
      {indentation.reset ? (
        <Button size="sm" onClick={indentation.reset}>
          Use default indentation
        </Button>
      ) : null}
    </div>
  );
}
