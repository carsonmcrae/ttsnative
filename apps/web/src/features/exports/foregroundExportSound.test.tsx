// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise export result feedback without a long export.
 * Scope: Active foreground results, delayed cancellation, and protection against replay.
 * Does NOT belong: Producing or listening to exported narration.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobOut } from '@/api/types';
import { announceOperation } from '@/lib/operationSounds';
import { useForegroundExportSound } from './useForegroundExportSound';

vi.mock('@/lib/operationSounds', () => ({ announceOperation: vi.fn() }));

function job(status: JobOut['status'], tick: number, id = 'sample') {
  return { status, id, updatedAt: new Date(tick * 1000).toISOString() };
}

function watch(initial = job('queued', 1), observing = true) {
  return renderHook(({ current, active }) => useForegroundExportSound(current, active), {
    initialProps: { current: initial, active: observing },
  });
}

describe('foreground export sounds', () => {
  beforeEach(() => vi.mocked(announceOperation).mockClear());

  it('distinguishes a later success or failure from cached state and only announces once', () => {
    const accepted = job('running', 2);
    const { result, rerender } = watch(job('failed', 1));
    expect(announceOperation).not.toHaveBeenCalled();
    act(() => result.current(accepted));
    rerender({ current: job('failed', 1), active: true });
    rerender({ current: job('succeeded', 3, 'another'), active: true });
    expect(announceOperation).not.toHaveBeenCalled();
    rerender({ current: job('succeeded', 3), active: true });
    rerender({ current: job('succeeded', 3), active: true });
    expect(announceOperation).toHaveBeenCalledExactlyOnceWith('completed');
    act(() => result.current(job('queued', 4)));
    rerender({ current: job('failed', 5), active: true });
    expect(vi.mocked(announceOperation).mock.calls).toEqual([['completed'], ['failed']]);
  });

  it('announces cancellation only when the requested job really cancels', () => {
    const current = job('running', 1);
    const { result, rerender } = watch(current);
    act(() => result.current(current, 'cancellation'));
    rerender({ current: job('running', 2), active: true });
    expect(announceOperation).not.toHaveBeenCalled();
    rerender({ current: job('canceled', 3), active: true });
    rerender({ current: job('canceled', 3), active: true });
    expect(announceOperation).toHaveBeenCalledExactlyOnceWith('canceled');

    act(() => result.current(job('succeeded', 4), 'cancellation'));
    expect(announceOperation).toHaveBeenCalledOnce();
  });

  it('does not replay results after closing or after a page restore', () => {
    const current = job('running', 2);
    const { result, rerender } = watch(current);
    act(() => result.current(current));
    rerender({ current, active: false });
    rerender({ current: job('succeeded', 3), active: true });
    expect(announceOperation).not.toHaveBeenCalled();

    act(() => result.current(job('queued', 4)));
    act(() => window.dispatchEvent(new Event('pagehide')));
    rerender({ current: job('failed', 5), active: true });
    expect(announceOperation).not.toHaveBeenCalled();
  });

  it('reports a new run that starts and finishes within one server timestamp', () => {
    const queued = job('queued', 2);
    const { result, rerender } = watch(queued);
    act(() => result.current(queued));
    rerender({ current: job('succeeded', 2), active: true });
    expect(announceOperation).toHaveBeenCalledExactlyOnceWith('completed');
  });

  it('ignores stale terminal snapshots until the resumed job becomes active again', () => {
    const cached = job('failed', 1);
    const { result, rerender } = watch(cached);
    act(() => result.current(job('queued', 1)));
    rerender({ current: { ...cached }, active: true });
    expect(announceOperation).not.toHaveBeenCalled();
    rerender({ current: job('running', 1), active: true });
    rerender({ current: job('failed', 1), active: true });
    expect(announceOperation).toHaveBeenCalledExactlyOnceWith('failed');
  });

  it('stops watching when the tab becomes hidden and ignores while it stays hidden', () => {
    let hidden = false;
    const visibility = vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    try {
      const { result, rerender } = watch();
      act(() => result.current(job('running', 1)));
      act(() => document.dispatchEvent(new Event('visibilitychange')));
      hidden = true;
      act(() => document.dispatchEvent(new Event('visibilitychange')));
      act(() => result.current(job('succeeded', 2)));
      rerender({ current: job('succeeded', 3), active: true });
      hidden = false;
      rerender({ current: job('succeeded', 4), active: true });
      expect(announceOperation).not.toHaveBeenCalled();
    } finally {
      visibility.mockRestore();
    }
  });
});
