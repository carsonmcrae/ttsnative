// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Override narration and output for one book in a batch export.
 * Scope: The batch form’s per-book fields, using the existing export request contract.
 * Does NOT belong: Jobs or audio rendering.
 */
import type { VoiceInfo } from '@/api/types';
import { Field, Input, Select } from '@/components/ui/Field';
import { FORMATS } from '@/features/exports/exportText';

export const BATCH_FORMATS = ['mp3', 'm4b'] as const;
export type BatchFormat = (typeof BATCH_FORMATS)[number];
export type BookOptions = {
  voiceId?: string | undefined;
  format?: BatchFormat | undefined;
  pace?: number | undefined;
  firstSection?: number;
  lastSection?: number;
};

export function BatchBookOptions({
  title,
  sections,
  choices,
  value,
  disabled,
  onChange,
}: Readonly<{
  title: string;
  sections: number;
  choices: readonly VoiceInfo[];
  value: BookOptions;
  disabled: boolean;
  onChange: (value: BookOptions) => void;
}>) {
  const end = value.lastSection ?? sections - 1;
  const start = value.firstSection ?? 0;

  return (
    <details className="text-sm">
      <summary className="w-fit cursor-pointer py-1 text-muted">Options for {title}</summary>
      <div className="mt-2 grid gap-3 rounded-md border border-line p-3 sm:grid-cols-2">
        <Field label="Narration voice">
          {({ id }) => (
            <Select
              id={id}
              value={value.voiceId ?? ''}
              disabled={disabled}
              onChange={(event) => onChange({ ...value, voiceId: event.target.value || undefined })}
            >
              <option value="">Book’s reading voice</option>
              {choices.map((voice) => (
                <option key={voice.id} value={voice.id}>
                  {voice.name} · {voice.language}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Output format">
          {({ id }) => (
            <Select
              id={id}
              value={value.format ?? ''}
              disabled={disabled}
              onChange={(event) =>
                onChange({
                  ...value,
                  format: (event.target.value || undefined) as BatchFormat | undefined,
                })
              }
            >
              <option value="">Batch format</option>
              {BATCH_FORMATS.map((format) => (
                <option key={format} value={format}>
                  {FORMATS[format].label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Speaking pace" hint="Leave blank to use your playback preference.">
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              type="number"
              value={value.pace ?? ''}
              disabled={disabled}
              min={0.5}
              max={2}
              step={0.05}
              onChange={(event) =>
                onChange({
                  ...value,
                  pace: event.target.value ? Number(event.target.value) : undefined,
                })
              }
            />
          )}
        </Field>
        {sections > 1 ? (
          <div className="grid grid-cols-2 gap-2">
            <Field label="First section">
              {({ id }) => (
                <Input
                  id={id}
                  type="number"
                  value={start + 1}
                  disabled={disabled}
                  min={1}
                  max={end + 1}
                  onChange={(event) =>
                    onChange({
                      ...value,
                      firstSection: Math.min(end, Math.max(0, Number(event.target.value) - 1)),
                    })
                  }
                />
              )}
            </Field>
            <Field label="Last section">
              {({ id }) => (
                <Input
                  id={id}
                  type="number"
                  value={end + 1}
                  disabled={disabled}
                  min={start + 1}
                  max={sections}
                  onChange={(event) =>
                    onChange({
                      ...value,
                      lastSection: Math.max(
                        start,
                        Math.min(sections - 1, Number(event.target.value) - 1),
                      ),
                    })
                  }
                />
              )}
            </Field>
          </div>
        ) : null}
      </div>
    </details>
  );
}
