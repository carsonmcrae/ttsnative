// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Mount an assistant panel with its normal application providers in browser unit tests.
 * Scope: Stub API routes, host navigation and an accessible launcher.
 * Does NOT belong: Supplying model responses or exercising production startup.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssistantLauncher } from '@/features/assistant/AssistantLauncher';
import { mockApi, renderWithApp } from './render';

export async function openAssistantPanel(routes: Record<string, unknown>, route = '/') {
  const api = mockApi(routes);
  const app = renderWithApp(<AssistantLauncher />, { path: '/*', route });
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'TTSNative Assistant' }));
  const assistant = await screen.findByRole('dialog', { name: 'TTSNative Assistant' });
  return { ...api, ...app, user, assistant, panel: within(assistant) };
}
