// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Compose Tailwind class names with conflict resolution.
 * Scope: `cn(...)` joins class names and lets later ones win, used by every component that accepts `className`.
 * Does NOT belong: Styling decisions.
 */
import { twMerge, type ClassNameValue } from 'tailwind-merge';

export function cn(...inputs: ClassNameValue[]): string {
  return twMerge(inputs);
}
