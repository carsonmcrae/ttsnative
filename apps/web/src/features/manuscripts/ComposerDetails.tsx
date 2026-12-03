// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Show useful writing context beside the active chapter.
 * Scope: Optional metadata, draft text estimates and the existing editor appearance settings.
 * Does NOT belong: Author-created data beyond the shared manuscript model.
 */
import { useDeferredValue, type ReactNode } from 'react';
import { AppearanceSelect } from '@/features/reader/ReadingAppearanceFields';
import { useWritingAppearance, WRITING_APPEARANCE_OPTIONS } from '@/lib/writingAppearance';
import { chapterMetrics } from './manuscriptMetrics';
import type { ManuscriptChapter } from './manuscriptData';

export function ComposerDetails({
  chapter,
  children,
}: Readonly<{ chapter: ManuscriptChapter; children: ReactNode }>) {
  const [appearance, update] = useWritingAppearance();
  const currentChapter = useDeferredValue(chapter);
  const { words, characters, minutes } = chapterMetrics(currentChapter);
  return (
    <aside
      aria-label="Composer details"
      className="flex min-w-0 flex-col gap-4 self-start rounded-[var(--radius-lg)] border border-line bg-surface p-4"
    >
      <section className="grid gap-3">
        <h2 className="text-sm font-semibold">Book details</h2>
        {children}
      </section>
      <section className="grid gap-2 border-t border-line pt-4">
        <h2 className="text-sm font-semibold">Chapter estimates</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-xs text-muted tabular-nums">
          <dt>Words</dt>
          <dd>{words.toLocaleString()}</dd>
          <dt>Characters</dt>
          <dd>{characters.toLocaleString()}</dd>
          <dt>Reading time</dt>
          <dd>{minutes.toLocaleString()} min</dd>
        </dl>
      </section>
      <section className="grid gap-3 border-t border-line pt-4">
        <h2 className="text-sm font-semibold">Writing appearance</h2>
        <AppearanceSelect
          label="Page width"
          options={WRITING_APPEARANCE_OPTIONS.width}
          value={appearance.width}
          onChange={(width) => update({ width })}
        />
        <AppearanceSelect
          label="Typeface"
          options={WRITING_APPEARANCE_OPTIONS.typeface}
          value={appearance.typeface}
          onChange={(typeface) => update({ typeface })}
        />
      </section>
    </aside>
  );
}
