// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify that batches report one truthful outcome.
 * Scope: Confirmed deletion, partial refusal, retry, failed uploads, and empty work.
 * Does NOT belong: Rendering or measuring the sounds themselves.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { playInterfaceSound } from './interfaceSounds';
import {
  announceBatch,
  announceOperation,
  operationCallback,
  runOperationBatch,
} from './operationSounds';

vi.mock('./interfaceSounds', () => ({ playInterfaceSound: vi.fn() }));

describe('operation sounds', () => {
  beforeEach(() => vi.mocked(playInterfaceSound).mockClear());

  it('announces a whole successful deletion batch only once', async () => {
    const run = vi.fn(async () => undefined);
    expect(await runOperationBatch(['first', 'second'], run, 'deleted')).toEqual([]);
    expect(run).toHaveBeenCalledTimes(2);
    expect(playInterfaceSound).toHaveBeenCalledExactlyOnceWith('trash');
  });

  it('uses a failure cue for partial deletion and retries only the remainder', async () => {
    const run = vi
      .fn<(id: string) => Promise<void>>()
      .mockResolvedValue(undefined)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('file is busy'));
    const left = await runOperationBatch(['first', 'second', 'third'], run, 'deleted');
    expect(left).toEqual(['second', 'third']);
    expect(run.mock.calls).toEqual([['first'], ['second']]);
    expect(playInterfaceSound).toHaveBeenCalledExactlyOnceWith('failure');

    expect(await runOperationBatch(left, run, 'deleted')).toEqual([]);
    expect(run.mock.calls.slice(2)).toEqual([['second'], ['third']]);
    expect(vi.mocked(playInterfaceSound).mock.calls).toEqual([['failure'], ['trash']]);
  });

  it('never uses the success chime for incomplete uploads or an empty batch', () => {
    announceBatch(1, 2, 'completed');
    announceBatch(0, 1, 'completed');
    announceBatch(0, 0, 'completed');
    announceBatch(2, 2, 'completed');
    expect(vi.mocked(playInterfaceSound).mock.calls).toEqual([
      ['failure'],
      ['failure'],
      ['success'],
    ]);
  });

  it('still runs completion callbacks while giving their confirmed result a cue', () => {
    const cacheRefresh = vi.fn(() => 'refreshed');
    expect(operationCallback('deleted', cacheRefresh)()).toBe('refreshed');
    expect(cacheRefresh).toHaveBeenCalledOnce();
    expect(playInterfaceSound).toHaveBeenCalledExactlyOnceWith('trash');
  });

  it('keeps accepted starts and cancellations distinct from ordinary transport controls', () => {
    announceOperation('started');
    announceOperation('canceled');
    expect(vi.mocked(playInterfaceSound).mock.calls).toEqual([
      ['play', false, { outcome: true }],
      ['pause', false, { outcome: true }],
    ]);
  });
});
