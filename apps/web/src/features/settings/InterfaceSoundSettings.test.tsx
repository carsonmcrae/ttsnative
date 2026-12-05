// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the sound preset and preview controls in Playback settings.
 * Scope: Accessible labels, local settings persistence, and the preview action.
 * Does NOT belong: Browser autoplay or audio processing.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { INTERFACE_SOUNDS_KEY, previewInterfaceSound } from '@/lib/interfaceSounds';
import type * as interfaceSounds from '@/lib/interfaceSounds';
import { InterfaceSoundSettings } from './InterfaceSoundSettings';

vi.mock('@/lib/interfaceSounds', async (importOriginal) => ({
  ...(await importOriginal<typeof interfaceSounds>()),
  previewInterfaceSound: vi.fn(),
}));

afterEach(() => localStorage.removeItem(INTERFACE_SOUNDS_KEY));

it('previews any cue while Off, uses a separate volume, and saves a new preset', async () => {
  const user = userEvent.setup();
  render(<InterfaceSoundSettings />);
  const mode = screen.getByRole('combobox', { name: 'Interface sounds' });
  expect(mode).toHaveValue('off');
  const preview = screen.getByRole('combobox', { name: 'Sound to preview' });
  expect(preview.querySelectorAll('option')).toHaveLength(12);
  await user.selectOptions(preview, 'trash');
  const play = screen.getByRole('button', { name: 'Preview sound' });
  await user.click(play);
  expect(previewInterfaceSound).toHaveBeenCalledWith('trash', 40, expect.any(MouseEvent));

  const volume = screen.getByRole('slider', { name: 'Interface sound volume' });
  volume.focus();
  await user.keyboard('{Home}');
  expect(play).toBeDisabled();
  await user.selectOptions(mode, 'minimal');
  expect(mode).toHaveAccessibleDescription(
    'Hear completed actions, errors and confirmed deletions.',
  );
  expect(JSON.parse(localStorage.getItem(INTERFACE_SOUNDS_KEY)!)).toEqual({
    mode: 'minimal',
    volume: 0,
  });
});
