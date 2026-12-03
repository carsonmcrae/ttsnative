// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Preview and edit reading and writing appearance in Settings.
 * Scope: Typography and canvas preferences for this device.
 * Does NOT belong: Global app palettes, narration settings shared by devices, or manuscript formatting.
 */
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import {
  AppearanceSelect,
  ReadingAppearanceFields,
} from '@/features/reader/ReadingAppearanceFields';
import { READING_TEXT_OPTIONS, readingTextStyle, type ReadingText } from '@/lib/readingText';
import {
  WRITING_APPEARANCE_OPTIONS,
  writingAppearanceStyle,
  type useWritingAppearance,
} from '@/lib/writingAppearance';

function AppearanceDetails({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <details className="group rounded-lg border border-line bg-surface">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 text-sm font-semibold">
        {title}
        <ChevronDown size={16} aria-hidden="true" className="text-muted group-open:rotate-180" />
      </summary>
      <div className="grid gap-4 border-t border-line p-4">{children}</div>
    </details>
  );
}

const WRITING_LABELS = {
  canvas: 'Writing canvas',
  typeface: 'Editor typeface',
  size: 'Editor text size',
  spacing: 'Editor line spacing',
  width: 'Manuscript width',
} as const;

export function DocumentAppearanceControls({
  text,
  setText,
  restoreText,
  writing,
}: Readonly<{
  text: ReadingText;
  setText: (patch: Partial<ReadingText>) => void;
  restoreText: () => void;
  writing: ReturnType<typeof useWritingAppearance>;
}>) {
  const [appearance, setWriting, restoreWriting] = writing;
  return (
    <div className="grid gap-3">
      <AppearanceDetails title="Reading appearance">
        <ReadingAppearanceFields text={text} setText={setText} deviceDefaults />
        <div className="max-w-xs">
          <AppearanceSelect
            label="Playback highlighting"
            options={READING_TEXT_OPTIONS.highlight}
            value={text.highlight}
            onChange={(highlight) => setText({ highlight })}
          />
        </div>
        <div className="rounded-lg border border-line bg-bg p-2 sm:p-3">
          <div
            aria-label="Reading text preview"
            className="document-prose reader-text mx-auto p-2 sm:p-4"
            data-typeface={text.typeface}
            data-heading-style={text.headings}
            style={readingTextStyle(text)}
          >
            <h3 className="reader-heading">The Lighthouse</h3>
            <p className={text.indent === 'first-line' ? 'indent-[1.5em]' : undefined}>
              The keeper climbed the old lighthouse every evening, and the lamp burned until dawn.
            </p>
            <p>
              <span className="reader-seg" data-active={text.highlight !== 'off'}>
                Beyond the glass, the sea stretched to the edge of the sky.
              </span>
            </p>
          </div>
        </div>
        <Button size="sm" className="justify-self-start" onClick={restoreText}>
          Reset reading appearance
        </Button>
      </AppearanceDetails>
      <AppearanceDetails title="Writing Desk appearance">
        <p className="text-sm text-muted">
          These settings apply to your editor. Your manuscript keeps its own formatting.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(WRITING_LABELS) as (keyof typeof WRITING_LABELS)[]).map((name) => (
            <AppearanceSelect
              key={name}
              label={WRITING_LABELS[name]}
              options={WRITING_APPEARANCE_OPTIONS[name]}
              value={appearance[name]}
              onChange={(value) => setWriting({ [name]: value })}
            />
          ))}
        </div>
        <div
          className="writing-desk-text"
          data-writing-canvas={appearance.canvas}
          style={writingAppearanceStyle(appearance)}
        >
          <p
            aria-label="Writing canvas preview"
            className="writing-editor rounded-lg border border-line px-4 py-3"
          >
            The room was still. She turned the page and began again.
          </p>
        </div>
        <Button size="sm" className="justify-self-start" onClick={restoreWriting}>
          Reset Writing Desk appearance
        </Button>
      </AppearanceDetails>
    </div>
  );
}
