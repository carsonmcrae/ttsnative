// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify how the reader distinguishes a book without a preset from a failed lookup.
 * Scope: The query's HTTP and malformed-response contracts and the value retained in its cache.
 * Does NOT belong: Changing preset assignments.
 */
import { screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { json, mockApi, renderWithApp } from '@/test/render';
import { useReadingPreset } from './presetQueries';

function Lookup() {
  const preset = useReadingPreset('book', true);
  return <output>{preset.status}</output>;
}

it.each([
  ['missing', () => json({ error: { code: 'no_preset', message: 'Not bundled' } }, 404), 'success'],
  ['unavailable', () => json({ error: { code: 'offline', message: 'Try again' } }, 503), 'error'],
  ['malformed', () => new Response('incomplete JSON'), 'error'],
] as const)('handles a %s preset response', async (_name, response, status) => {
  mockApi({ 'GET /api/documents/book/preset': response });
  const { queryClient } = renderWithApp(<Lookup />);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(status));
  expect(queryClient.getQueryData(['documents', 'book', 'reading-preset'])).toBe(
    status === 'success' ? null : undefined,
  );
});
