// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Download and restore preferences for this Windows app or browser profile.
 * Scope: Local file picker, change preview and confirmation before writing.
 * Does NOT belong: Uploading, moving library data, or changing settings on other devices.
 */
import { Download } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { FilePicker } from '@/components/ui/FilePicker';
import { LargeFileWarning } from '@/components/ui/LargeFileWarning';
import { FailureBanner } from '@/components/ui/RecoverableError';
import {
  collectDevicePreferences,
  type PreferenceChange,
  PreferenceBackupValidationError,
  previewDevicePreferences,
  restoreDevicePreferences,
} from './devicePreferenceBackup';

function saveJson(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'ttsnative-device-preferences.json';
    anchor.click();
  } finally {
    globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function ChangePreview({ changes }: Readonly<{ changes: readonly PreferenceChange[] }>) {
  return (
    <div className="grid gap-3">
      <p>Apply these preferences in this Windows app or browser profile.</p>
      <ul className="max-h-44 divide-y divide-line overflow-y-auto rounded-lg border border-line">
        {changes.map(({ label, key, before }) => (
          <li key={key} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-3 py-1.5">
            <span>{label}</span>
            <span className="text-xs">{before === null ? 'Add' : 'Replace'}</span>
          </li>
        ))}
      </ul>
      <p>Save open work before reloading to apply your choices.</p>
    </div>
  );
}

export function DevicePreferenceBackups() {
  const [preview, setPreview] = useState<PreferenceChange[] | null>(null);
  const [reading, setReading] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [bytes, setBytes] = useState<number>();

  function download() {
    setStatus('');
    setError(null);
    try {
      const backup = collectDevicePreferences();
      if (backup.count) saveJson(backup.text);
      if (backup.skipped) {
        setStatus(
          backup.count
            ? 'Download started. Unreadable preferences were skipped.'
            : 'There are no readable device preferences to download.',
        );
      } else {
        setStatus(
          backup.count ? 'Download started.' : 'There are no saved device preferences yet.',
        );
      }
    } catch (error_) {
      setError(error_);
    }
  }

  async function inspect(file: File) {
    setStatus('');
    setError(null);
    setPreview(null);
    setBytes(file.size);
    setReading(true);
    try {
      const changes = await previewDevicePreferences(file);
      if (changes.length) setPreview(changes);
      else setStatus('The device preferences in this file already match.');
    } catch (error_) {
      setError(error_);
    } finally {
      setReading(false);
    }
  }

  function restore(changes: readonly PreferenceChange[]) {
    setPreview(null);
    try {
      restoreDevicePreferences(changes);
      setStatus(
        'Device preferences restored. Reload this browser tab or restart the Windows app to apply them.',
      );
    } catch (error_) {
      setError(error_);
    }
  }

  return (
    <section
      aria-labelledby="device-preferences-heading"
      className="grid min-w-0 gap-3 border-t border-line pt-5"
    >
      <div>
        <h3 id="device-preferences-heading" className="font-semibold">
          Device preferences
        </h3>
        <p className="mt-1 max-w-prose text-muted">
          Save a small JSON file with this app or browser profile’s appearance, reading, audio and
          voice preferences. Use the portable ZIP for your library.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          icon={<Download size={16} aria-hidden="true" />}
          disabled={reading}
          onClick={download}
        >
          Download device preferences
        </Button>
        <FilePicker
          label="Choose preferences JSON"
          accept=".json,application/json"
          disabled={reading}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void inspect(file);
          }}
        />
      </div>
      {preview ? null : <LargeFileWarning bytes={bytes} threshold={256 * 1024} />}
      <BackupProblem error={error} />
      <StatusRegion className="text-muted empty:sr-only">
        {reading ? 'Reading device preferences…' : status}
      </StatusRegion>
      {preview ? (
        <ConfirmDialog
          open
          title="Restore device preferences?"
          size="lg"
          description={
            <div className="grid gap-3">
              <LargeFileWarning bytes={bytes} threshold={256 * 1024} />
              <ChangePreview changes={preview} />
            </div>
          }
          confirmLabel="Restore preferences"
          onOpenChange={closeOnly(() => setPreview(null))}
          onConfirm={() => restore(preview)}
        />
      ) : null}
    </section>
  );
}

function BackupProblem({ error }: Readonly<{ error: unknown }>) {
  if (error instanceof PreferenceBackupValidationError)
    return (
      <Banner tone="error" report={false}>
        {error.message}
      </Banner>
    );
  return error ? <FailureBanner error={error} /> : null;
}
