// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify the app-wide safety net for asynchronous actions.
 * Scope: Long reads and writes, failure references and safe recovery.
 * Does NOT belong: Retrying destructive requests.
 */
import { QueryClient, QueryClientProvider, useQuery, useMutation } from '@tanstack/react-query';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ActionFeedback } from './ActionFeedback';
import { FailureBanner } from '@/components/ui/RecoverableError';

function mount({
  read = async () => 1,
  write = async () => 1,
  inline = false,
  quiet = false,
} = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Page() {
    const request = useQuery({ queryKey: ['test'], queryFn: read, meta: { quiet } });
    const save = useMutation({ mutationFn: write });
    return (
      <>
        <button onClick={() => save.mutate()}>Save</button>
        {inline && request.error ? <FailureBanner error={request.error} /> : null}
        {request.data}
      </>
    );
  }
  return render(
    <QueryClientProvider client={client}>
      <ActionFeedback />
      <Page />
    </QueryClientProvider>,
  );
}
afterEach(() => vi.useRealTimers());
const tick = async (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

it('times slow reads, retries an active read and clears the indicator', async () => {
  vi.useFakeTimers();
  const read = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => setTimeout(() => reject(new Error('Unavailable')), 1300)),
    )
    .mockResolvedValue(42);
  mount({ read });
  await tick(1100);
  expect(screen.getByText('Loading…')).toBeVisible();
  await tick(600);
  expect(screen.getByText(/Error ID/)).toBeVisible();
  fireEvent.click(screen.getByText('Retry'));
  await tick(50);
  expect(screen.getByText('42')).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('offers a dismissible error without repeating a write', async () => {
  vi.useFakeTimers();
  const write = vi.fn(
    () =>
      new Promise<number>((_resolve, reject) =>
        setTimeout(() => reject(new Error('Failed')), 1500),
      ),
  );
  mount({ write });
  fireEvent.click(screen.getByText('Save'));
  await tick(1100);
  expect(screen.getByText('Working…')).toBeVisible();
  await tick(800);
  expect(screen.getByText(/before trying again/)).toBeVisible();
  fireEvent.click(screen.getByText('Dismiss'));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(write).toHaveBeenCalledTimes(1);
});

it('does not repeat inline errors or announce optional status polling failures', async () => {
  vi.useFakeTimers();
  const read = vi.fn().mockRejectedValue(new Error('Missing'));
  const first = mount({ read, inline: true });
  await tick(500);
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  read.mockResolvedValueOnce(24);
  fireEvent.click(screen.getByText('Retry'));
  await tick(100);
  expect(screen.getByText('24')).toBeVisible();
  first.unmount();
  mount({ read, quiet: true });
  await tick(500);
  expect(screen.queryByRole('alert')).toBeNull();
});
