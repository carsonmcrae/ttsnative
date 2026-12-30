// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Choose a device-wide theme by previewing its surfaces and accent.
 * Scope: Presets, live accent customization and controls for device contrast.
 * Does NOT belong: Document layout or playback preferences.
 */
import { Check, Monitor, Palette } from 'lucide-react';
import * as RadioGroup from '@radix-ui/react-radio-group';
import { Button } from '@/components/ui/Button';
import { Field, Select } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import type { ContrastChoice } from '@/lib/contrast';
import {
  CUSTOM_THEME_ACCENTS,
  CUSTOM_THEME_BASES,
  DEFAULT_CUSTOM_THEME,
  THEME_CHOICES,
  THEME_LABELS,
  isDarkTheme,
  type CustomTheme,
  type ThemeChoice,
} from '@/lib/theme';

const ACCENT_LABELS = {
  default: 'Theme accent',
  indigo: 'Indigo',
  teal: 'Teal',
  berry: 'Berry',
};
const ITEM =
  'relative rounded-[var(--radius-md)] border border-line-strong hover:bg-surface-2 data-[state=checked]:border-accent data-[state=checked]:bg-accent-soft data-[state=checked]:text-accent-text';

function SelectedCheck() {
  return (
    <RadioGroup.Indicator className="shrink-0">
      <Check aria-hidden="true" size={15} strokeWidth={2.5} />
    </RadioGroup.Indicator>
  );
}

function ThemeSwatch({ theme, custom }: Readonly<{ theme: ThemeChoice; custom: CustomTheme }>) {
  if (theme === 'system') {
    return (
      <span className="flex h-10 items-center justify-center rounded-sm border border-line bg-surface-2 text-muted">
        <Monitor size={18} />
      </span>
    );
  }
  const base = theme === 'custom' ? custom.base : theme;
  return (
    <span
      data-theme={theme}
      data-theme-base={theme === 'custom' ? base : undefined}
      data-theme-accent={theme === 'custom' ? custom.accent : undefined}
      className={cn(
        'grid h-10 grid-cols-[24%_1fr] grid-rows-[1fr_24%] overflow-hidden rounded-sm border border-line-strong bg-bg',
        isDarkTheme(base) && 'dark',
      )}
    >
      <span className="border-r border-line bg-sidebar" />
      <span className="flex items-center gap-1.5 px-2">
        <span className="h-1.5 w-4 rounded-full bg-text" />
        <span className="size-2 rounded-full bg-accent" />
      </span>
      <span className="col-span-2 border-t border-line bg-player" />
    </span>
  );
}

function CustomThemeControls({
  theme,
  onChange,
}: Readonly<{ theme: CustomTheme; onChange: (theme: CustomTheme) => void }>) {
  return (
    <fieldset className="grid gap-3 rounded-[var(--radius-md)] border border-line p-3 sm:grid-cols-2">
      <legend className="px-1 text-sm font-medium">Customize theme</legend>
      <Field label="Base palette">
        {({ id }) => (
          <Select
            id={id}
            value={theme.base}
            onChange={(event) => {
              const base = CUSTOM_THEME_BASES.find((value) => value === event.target.value);
              if (base) onChange({ ...theme, base });
            }}
          >
            {CUSTOM_THEME_BASES.map((base) => (
              <option key={base} value={base}>
                {THEME_LABELS[base]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Accent color">
        {({ id }) => (
          <Select
            id={id}
            value={theme.accent}
            onChange={(event) => {
              const accent = CUSTOM_THEME_ACCENTS.find((value) => value === event.target.value);
              if (accent) onChange({ ...theme, accent });
            }}
          >
            {CUSTOM_THEME_ACCENTS.map((accent) => (
              <option key={accent} value={accent}>
                {ACCENT_LABELS[accent]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button className="w-fit" size="sm" onClick={() => onChange(DEFAULT_CUSTOM_THEME)}>
        Reset custom theme
      </Button>
    </fieldset>
  );
}

export function ThemeControls({
  theme,
  setTheme,
  custom,
  setCustom,
}: Readonly<{
  theme: ThemeChoice;
  setTheme: (choice: ThemeChoice) => void;
  custom: CustomTheme;
  setCustom: (theme: CustomTheme) => void;
}>) {
  return (
    <>
      <div className="grid gap-2">
        <h3 className="text-sm font-semibold">Theme</h3>
        <RadioGroup.Root
          aria-label="Theme"
          className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4"
          value={theme}
          onValueChange={(next) => setTheme(next as ThemeChoice)}
        >
          {THEME_CHOICES.map((choice) => (
            <RadioGroup.Item key={choice} value={choice} className={cn(ITEM, 'p-2 text-left')}>
              <span aria-hidden="true" className="block">
                <ThemeSwatch theme={choice} custom={custom} />
              </span>
              <span className="mt-2 flex items-center justify-between gap-1 text-xs font-semibold sm:text-sm">
                {THEME_LABELS[choice]}
                <SelectedCheck />
                {choice === 'custom' && theme !== choice ? (
                  <Palette aria-hidden="true" size={15} className="shrink-0 text-muted" />
                ) : null}
              </span>
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      </div>
      {theme === 'custom' ? <CustomThemeControls theme={custom} onChange={setCustom} /> : null}
    </>
  );
}

export function ContrastControls({
  contrast,
  setContrast,
}: Readonly<{
  contrast: ContrastChoice;
  setContrast: (choice: ContrastChoice) => void;
}>) {
  return (
    <div className="grid gap-2">
      <h3 className="text-sm font-semibold">Contrast</h3>
      <RadioGroup.Root
        aria-label="Contrast"
        aria-describedby="appearance-contrast-hint"
        className="grid max-w-xs grid-cols-2 gap-2"
        value={contrast}
        onValueChange={(next) => setContrast(next === 'more' ? 'more' : 'system')}
      >
        {(
          [
            ['system', 'Standard'],
            ['more', 'High'],
          ] as const
        ).map(([choice, label]) => (
          <RadioGroup.Item
            key={choice}
            value={choice}
            className={cn(
              ITEM,
              'grid min-h-11 grid-cols-[1fr_15px] items-center gap-2 px-3 text-left text-sm',
            )}
          >
            <span>{label}</span>
            <SelectedCheck />
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
      <p id="appearance-contrast-hint" className="text-[13px] text-muted">
        High strengthens text, outlines and narration highlights. Standard follows your system’s
        contrast setting.
      </p>
    </div>
  );
}
