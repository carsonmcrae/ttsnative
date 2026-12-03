// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Point people to a portable library backup before a desktop update.
 * Scope: Shared backup guidance and link for direct and Microsoft Store installs.
 * Does NOT belong: Creating an archive or running an update.
 */
import { DatabaseBackup } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { buttonClasses } from '@/components/ui/Button';

const BACKUP_SETTINGS = '/settings?backup=update#backup-recovery';

export function UpdateBackup({
  store = false,
  onLeave,
  children,
}: Readonly<{ store?: boolean; onLeave?: () => void; children?: ReactNode }>) {
  return (
    <section className="grid gap-3 rounded-[var(--radius-md)] border border-line bg-surface-2 p-4">
      <div className="grid gap-1">
        <h3 className="text-sm font-semibold">Back up your library before updating</h3>
        {store ? (
          <p className="text-sm text-muted">
            Microsoft Store controls when updates install. Save a backup now so you have a copy if
            you need to recover later.
          </p>
        ) : null}
        <p className="text-sm text-muted">
          Create a Complete backup, verify it, and download the ZIP to a separate drive. Keep that
          copy so you can recover your library if an update is interrupted or the library won’t open
          afterward. Save Device preferences beside it to keep your layout and voice favorites.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link to={BACKUP_SETTINGS} onClick={onLeave} className={buttonClasses('primary', 'sm')}>
          <DatabaseBackup size={16} aria-hidden="true" />
          Back up first
        </Link>
        {children}
      </div>
    </section>
  );
}
