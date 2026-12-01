// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep catalog search visible with optional refinement controls nearby.
 * Scope: The filter disclosure, its active count and a responsive search row.
 * Does NOT belong: The query, filtering logic or selected values.
 */
import { SlidersHorizontal } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './Button';
import { Field, Select } from './Field';

export function SearchFilters({
  search,
  label = 'Filters & sort',
  activeCount,
  children,
}: Readonly<{
  search: ReactNode;
  label?: string;
  activeCount: number;
  children: ReactNode;
}>) {
  const [expanded, setExpanded] = useState(false);
  const panel = useId();

  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-end gap-2">
        <div className="min-w-0 flex-1">{search}</div>
        <Button
          icon={<SlidersHorizontal size={16} aria-hidden="true" />}
          aria-label={activeCount > 0 ? `${label}, ${activeCount} active` : label}
          aria-expanded={expanded}
          aria-controls={panel}
          onClick={() => setExpanded((previous) => !previous)}
          className={cn('gap-1.5 px-2.5 max-sm:h-11 sm:px-3', expanded && 'border-accent')}
        >
          {label}
          {activeCount > 0 ? (
            <span
              aria-hidden="true"
              className="min-w-5 rounded-full bg-accent-soft px-1 text-center text-xs text-accent-text tabular-nums"
            >
              {activeCount}
            </span>
          ) : null}
        </Button>
      </div>
      <div
        id={panel}
        hidden={!expanded}
        className="mt-3 rounded-[var(--radius-lg)] border border-line bg-surface-2 p-3"
      >
        {children}
      </div>
    </div>
  );
}

type Choice<Value extends string> = { value: Value; label: string };

export function FilterSelect<Value extends string>({
  label,
  className,
  value,
  choices,
  onChange,
}: Readonly<{
  label: string;
  className?: string;
  value: Value;
  choices: readonly Choice<Value>[];
  onChange: (value: Value) => void;
}>) {
  return (
    <Field label={label} className={cn('min-w-0', className)}>
      {({ id }) => (
        <Select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value as Value)}
          className="max-sm:h-11"
        >
          {choices.map(({ value: option, label: name }) => (
            <option key={option} value={option}>
              {name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}
