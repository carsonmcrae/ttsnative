// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Share external manuscript protection queries between Settings and Writing Desk.
 * Scope: Host status, destination settings and validated recovery calls.
 * Does NOT belong: Draft saves, reading copy creation or user-facing actions.
 */
import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import type { components } from './schema.gen';

const root = '/api/recovery/manuscripts';
export const protectionKey = ['manuscript-protection'] as const;
export const snapshotsKey = [...protectionKey, 'snapshots'] as const;

export type Protection = components['schemas']['ProtectionStatus'];
export type ManuscriptSnapshot = components['schemas']['SnapshotInfo'];
export type SettingsUpdate = components['schemas']['ProtectionSettings'];

export const protectionLabels: Record<components['schemas']['BookProtection']['state'], string> = {
  pending: 'External backup pending',
  current: 'External backup current',
  failed: 'External backup unavailable',
  disabled: 'Automatic backup off',
};

export function useManuscriptProtection(enabled = true) {
  return useQuery({
    queryKey: protectionKey,
    queryFn: ({ signal }) => api<Protection>(root, { signal }),
    enabled,
    refetchInterval: 10_000,
  });
}

export function saveProtection(settings: SettingsUpdate) {
  return api<Protection>(root, { method: 'PUT', json: settings });
}

export function backUpManuscripts() {
  return api<Protection>(root + '/backup', { method: 'POST', json: {} });
}

export function openManuscriptBackupFolder() {
  return api(root + '/open', { method: 'POST' });
}

export function chooseManuscriptBackupFolder() {
  return api<{ directory: string | null }>(root + '/choose-directory', { method: 'POST' });
}

export function listManuscriptSnapshots(signal: AbortSignal) {
  return api<ManuscriptSnapshot[]>(root + '/snapshots', { signal });
}

export function inspectManuscriptBackup(file: File) {
  return api<ManuscriptSnapshot>(root + '/inspect-upload', {
    method: 'POST',
    body: file.slice(0, file.size, 'application/zip'),
  });
}

export function restoreManuscriptBackup(source: string | File) {
  if (typeof source === 'string')
    return api<{ id: string; title: string }>(
      root + '/snapshots/' + encodeURIComponent(source) + '/restore',
      {
        method: 'POST',
      },
    );
  return api<{ id: string; title: string }>(root + '/restore-upload', {
    method: 'POST',
    body: source.slice(0, source.size, 'application/zip'),
  });
}
