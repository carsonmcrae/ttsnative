// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Present the platform file picker with the app’s button styling.
 * Scope: Native file input, accessible name, and visible keyboard focus.
 * Does NOT belong: File validation, transfer, or selected-file details.
 */
import { FolderOpen } from 'lucide-react';
import type { ComponentPropsWithRef } from 'react';
import { buttonClasses } from './Button';

type FilePickerProps = Omit<ComponentPropsWithRef<'input'>, 'type' | 'className' | 'children'> & {
  label: string;
  variant?: 'primary' | 'secondary';
};

export function FilePicker({ label, variant, ...input }: Readonly<FilePickerProps>) {
  return (
    <span
      className={buttonClasses(
        variant,
        'md',
        'relative w-fit has-disabled:opacity-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2',
      )}
    >
      <FolderOpen size={16} aria-hidden="true" />
      <span aria-hidden="true">{label}</span>
      <input
        aria-label={label}
        {...input}
        type="file"
        className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
      />
    </span>
  );
}
