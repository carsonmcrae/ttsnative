// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify theme and background controls in Settings.
 * Scope: Selection, independent theme switching, and restoring defaults.
 * Does NOT belong: CSS rendering (Playwright).
 */
import { fireEvent, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { api, renderSettings } from '@/test/settings';

it('mixes a background with different palettes and restores a solid canvas', async () => {
  api();
  const { user } = renderSettings();
  const root = document.documentElement;
  await user.click(screen.getByRole('radio', { name: 'Blush Pink' }));
  await user.click(screen.getByText('Background design', { selector: 'summary span' }));
  const design = screen.getByLabelText('Background design');
  await user.selectOptions(design, 'dots');
  await user.selectOptions(screen.getByLabelText('Pattern intensity'), 'standard');
  await user.selectOptions(screen.getByLabelText('Pattern spacing'), 'wide');
  expect(root).toHaveAttribute('data-theme', 'blush-pink');
  expect(root).toHaveAttribute('data-background-design', 'dots');
  expect(root).toHaveAttribute('data-background-intensity', 'standard');
  expect(root).toHaveAttribute('data-background-spacing', 'wide');

  await user.click(screen.getByRole('radio', { name: 'Ocean Blue' }));
  expect(root).toHaveAttribute('data-background-design', 'dots');
  await user.selectOptions(design, 'solid');
  expect(root).not.toHaveAttribute('data-background-design');
  expect(root).toHaveAttribute('data-theme', 'ocean-blue');
  await user.selectOptions(design, 'linen');
  expect(screen.getByLabelText('Pattern spacing')).toHaveValue('wide');

  await user.click(screen.getByRole('button', { name: 'Restore appearance defaults' }));
  await user.click(screen.getByRole('button', { name: 'Restore appearance' }));
  expect(design).toHaveValue('solid');
  expect(root).not.toHaveAttribute('data-background-design');
  expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
  await user.selectOptions(design, 'ruled');
  expect(screen.getByLabelText('Pattern spacing')).toHaveValue('standard');
  expect(screen.getByLabelText('Pattern intensity')).toHaveValue('subtle');
});

it('previews a custom theme and resets its colors independently', async () => {
  api();
  const { user } = renderSettings();
  const root = document.documentElement;
  await user.click(screen.getByRole('radio', { name: 'Custom' }));
  const base = screen.getByLabelText('Base palette');
  const accent = screen.getByLabelText('Accent color');
  await user.selectOptions(base, 'forest-green');
  await user.selectOptions(accent, 'berry');
  fireEvent.change(base, { target: { value: 'unsupported' } });
  fireEvent.change(accent, { target: { value: 'unsupported' } });
  expect(root).toHaveAttribute('data-theme', 'custom');
  expect(root).toHaveAttribute('data-theme-base', 'forest-green');
  expect(root).toHaveAttribute('data-theme-accent', 'berry');
  await user.click(screen.getByRole('button', { name: 'Reset custom theme' }));
  expect(root).toHaveAttribute('data-theme-base', 'paper');
  expect(root).toHaveAttribute('data-theme-accent', 'default');
  expect(screen.getByRole('radio', { name: 'Custom' })).toBeChecked();
});
