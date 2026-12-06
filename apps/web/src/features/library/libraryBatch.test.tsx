// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that an active library batch cannot be closed in the middle of a request.
 * Scope: Dismissal, completed items, and retry of unfinished items.
 * Does NOT belong: Document authorization or storage operations.
 */
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useLibraryBatch } from './useLibraryBatch';

it('keeps the dialog open during a request and retries only the unfinished item', async () => {
  const close = vi.fn();
  const { result } = renderHook(() => useLibraryBatch(['first', 'second'], close));
  act(() => result.current.close());
  expect(close).toHaveBeenCalledOnce();
  close.mockClear();

  let finish = () => {};
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const process = vi.fn(async (item: string) => {
    if (item === 'first') await pending;
    else throw new Error('File is still in use.');
  });
  let batch: Promise<void> = Promise.resolve();
  act(() => {
    batch = result.current.run(process, 'deleted');
  });
  expect(result.current.busy).toBe(true);
  act(() => result.current.close());
  expect(close).not.toHaveBeenCalled();
  await act(async () => {
    finish();
    await batch;
  });
  expect(result.current.remaining).toEqual(['second']);
  expect(result.current.busy).toBe(false);
  const retry = vi.fn(async () => {});
  await act(() => result.current.run(retry, 'deleted'));
  expect(retry).toHaveBeenCalledExactlyOnceWith('second');
  expect(close).toHaveBeenCalledOnce();
});
