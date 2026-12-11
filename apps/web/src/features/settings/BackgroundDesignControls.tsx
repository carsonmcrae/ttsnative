// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Preview and adjust the decorative canvas in Settings.
 * Scope: Design, intensity and spacing for the current device.
 * Does NOT belong: Palette tokens or document layout.
 */
import { ChevronDown } from 'lucide-react';
import { AppearanceSelect } from '@/features/reader/ReadingAppearanceFields';
import { BACKGROUND_DESIGN_OPTIONS, type BackgroundDesign } from '@/lib/backgroundDesign';
import { cn } from '@/lib/cn';

function PatternSample({
  background,
  className,
}: Readonly<{ background: BackgroundDesign; className: string }>) {
  return (
    <span
      aria-hidden="true"
      className={cn('background-design-preview block rounded-sm border border-line', className)}
      data-background-design={background.design}
      data-background-intensity={background.intensity}
      data-background-spacing={background.spacing}
    />
  );
}

export function BackgroundDesignControls({
  background,
  onChange,
}: Readonly<{ background: BackgroundDesign; onChange: (background: BackgroundDesign) => void }>) {
  const { design, intensity, spacing } = background;
  return (
    <details className="group rounded-lg border border-line bg-surface">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-lg px-4 py-2 text-sm">
        <PatternSample background={background} className="h-6 w-10 shrink-0" />
        <span className="flex-1 font-semibold">Background design</span>
        <span className="text-muted">{BACKGROUND_DESIGN_OPTIONS.design[design]}</span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className="shrink-0 text-muted group-open:rotate-180"
        />
      </summary>
      <div className="grid gap-4 border-t border-line p-4 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid gap-3">
          <AppearanceSelect
            label="Background design"
            options={BACKGROUND_DESIGN_OPTIONS.design}
            value={design}
            onChange={(next) => onChange({ ...background, design: next })}
          />
          {design === 'solid' ? null : (
            <div className="grid gap-3 min-[460px]:grid-cols-2">
              <AppearanceSelect
                label="Pattern intensity"
                options={BACKGROUND_DESIGN_OPTIONS.intensity}
                value={intensity}
                onChange={(next) => onChange({ ...background, intensity: next })}
              />
              <AppearanceSelect
                label="Pattern spacing"
                options={BACKGROUND_DESIGN_OPTIONS.spacing}
                value={spacing}
                onChange={(next) => onChange({ ...background, spacing: next })}
              />
            </div>
          )}
          <p className="text-[13px] text-muted">
            Patterns decorate the app canvas. Reading and writing surfaces stay solid.
          </p>
        </div>
        <PatternSample background={background} className="min-h-20 sm:min-h-28" />
      </div>
    </details>
  );
}
