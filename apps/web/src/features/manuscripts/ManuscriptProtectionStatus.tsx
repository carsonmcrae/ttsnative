// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Show whether the Writing Desk's saved revision is protected externally.
 * Scope: Host-only status and a link to backup settings.
 * Does NOT belong: Saving text, background backup scheduling or recovery.
 */
import { Link } from 'react-router';
import { protectionLabels, useManuscriptProtection } from '@/api/manuscriptProtection';
import { StatusRegion } from '@/components/ui/Feedback';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { manuscriptDate } from './manuscriptData';

export function ManuscriptProtectionStatus({
  id,
  revision,
}: Readonly<{ id: string; revision: number }>) {
  const host = onThisComputer();
  const protection = useManuscriptProtection(host);
  if (!host) return <span>Manage manuscript backups on the host computer.</span>;
  const entry = protection.data?.manuscripts.find((item) => item.id === id);
  let status = 'Checking external backup…';
  if (protection.isError) status = protectionLabels.failed;
  else if (entry) {
    const newerSave = entry.state === 'current' && entry.backupRevision !== revision;
    status = protectionLabels[newerSave ? 'pending' : entry.state];
  } else if (protection.data) {
    status = protectionLabels[protection.data.enabled ? 'pending' : 'disabled'];
  }

  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <StatusRegion label="Manuscript protection">
        {status}
        {entry?.lastSuccessfulAt ? ' · Last backup ' + manuscriptDate(entry.lastSuccessfulAt) : ''}
      </StatusRegion>
      <Link to="/settings#backup-recovery" className="text-accent-text underline">
        Manage backups
      </Link>
    </div>
  );
}
