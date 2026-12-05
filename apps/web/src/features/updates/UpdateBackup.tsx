// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Explain backup options before a desktop update.
 * Scope: Shared backup guidance and link for direct and Microsoft Store installs.
 * Does NOT belong: Creating an archive or running an update.
 */
import { DatabaseBackup } from 'lucide-react';
import { Link } from 'react-router';
import { buttonClasses } from '@/components/ui/Button';

const BACKUP_SETTINGS = '/settings?backup=update#backup-recovery';

export function UpdateBackup({
  store = false,
  onLeave,
}: Readonly<{ store?: boolean; onLeave?: () => void }>) {
  return (
    <section className="grid gap-3 rounded-[var(--radius-md)] border border-line bg-surface-2 p-4">
      <div className="grid gap-1">
        <h3 className="text-sm font-semibold">Library backup before updating</h3>
        <p className="text-sm text-muted">
          {store
            ? 'Microsoft Store controls when updates install. Save a backup now so you have a copy if you need to recover later.'
            : 'Before the signed update starts, TTSNative creates and verifies a Complete backup on this computer. Pause exports and let voice or engine jobs finish first.'}
        </p>
        <p className="text-sm text-muted">
          For protection against drive failure, create and verify a Complete backup and download the
          ZIP to another drive. Save Device preferences beside it to keep your layout and voice
          favorites.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link to={BACKUP_SETTINGS} onClick={onLeave} className={buttonClasses('primary', 'sm')}>
          <DatabaseBackup size={16} aria-hidden="true" />
          Back up first
        </Link>
      </div>
    </section>
  );
}
