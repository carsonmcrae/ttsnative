// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Present rich options for an editable or filterable picker.
 * Scope: The accessible listbox container and its label; callers provide the option groups.
 * Does NOT belong: Filtering, keyboard handling, or making a selection.
 */
import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ListboxProps {
  id?: string;
  label: string;
  className: string;
  children: ReactNode;
}

export function Listbox({ id, label, className, children }: Readonly<ListboxProps>) {
  // An editable or filterable picker needs rich options and lets its separate search field
  // control the results. A native <select> takes its own focus and accepts plain option labels.
  return (
    <div // NOSONAR(typescript:S6819): custom listbox, see the comment above
      id={id}
      className={className}
      role="listbox"
      aria-label={label}
    >
      {children}
    </div>
  );
}

type OptionProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'role' | 'type' | 'aria-selected'
> & {
  selected: boolean;
};

export function ListboxOption({ selected, ...props }: Readonly<OptionProps>) {
  return <button {...props} type="button" role="option" aria-selected={selected} />;
}
