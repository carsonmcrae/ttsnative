// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Restore selected preferences from Settings with a preview.
 * Scope: Device appearance, reading text and shared playback or voice choices.
 * Does NOT belong: Disconnecting integrations or removing personal content.
 */
import { useState } from 'react';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { StatusRegion } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
import { resetInterfaceSounds } from '@/lib/interfaceSounds';
import { usePlaybackPreferences } from './PreferenceSections';

const scopes = {
  all: {
    label: 'All app and reading preferences',
    completion: 'Appearance and playback defaults restored.',
    preview:
      'Restore device appearance, reading and writing appearance, playback, interface sounds and the default voice.',
  },
  appearance: {
    label: 'Appearance',
    completion: 'Appearance defaults restored.',
    preview:
      'Restore the system theme, custom colors, solid background, standard contrast and 100% app zoom on this device.',
  },
  reading: {
    label: 'Reading preferences',
    completion: 'Reading defaults restored.',
    preview: 'Restore reading text size, spacing, typeface, highlighting and follow-along.',
  },
  playback: {
    label: 'Playback',
    completion: 'Playback defaults restored.',
    preview:
      'Restore 1× playback speed and pace, 15-second skip, one sentence repeat and MP3 exports.',
  },
  voice: {
    label: 'Default voice',
    completion: 'Default voice restored.',
    preview: 'Restore Heart as the default voice for documents.',
  },
} as const;
type Scope = keyof typeof scopes;

export function RestoreDefaults({
  restoreAppearance,
  restoreChrome,
  restoreReading,
}: Readonly<{
  restoreAppearance: () => void;
  restoreChrome: () => void;
  restoreReading: () => void;
}>) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>('all');
  const [restored, setRestored] = useState(false);
  const { save, restore } = usePlaybackPreferences();

  function confirm() {
    const complete = () => {
      setRestored(true);
      setOpen(false);
    };
    if (scope === 'appearance') {
      restoreChrome();
      complete();
    } else {
      void restore(
        () => {
          if (scope === 'all') {
            restoreAppearance();
            resetInterfaceSounds();
          }
          if (scope === 'reading') restoreReading();
          complete();
        },
        scope === 'all' ? null : scope,
      );
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        onClick={() => {
          save.reset();
          setRestored(false);
          setScope('all');
          setOpen(true);
        }}
      >
        Restore defaults…
      </Button>
      {restored ? <StatusRegion>{scopes[scope].completion}</StatusRegion> : null}
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          if (!save.isPending) setOpen(next);
        }}
        title="Restore app and reading defaults?"
        size="lg"
        description={
          <div className="flex flex-col gap-3">
            <Field label="Preferences to restore">
              {({ id }) => (
                <Select
                  id={id}
                  value={scope}
                  disabled={save.isPending}
                  onChange={(event) => {
                    save.reset();
                    setScope(event.target.value as Scope);
                  }}
                >
                  {Object.entries(scopes).map(([value, { label }]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <p>{scopes[scope].preview}</p>
            <p>
              Your library, models, custom entries, included books, connections and pairings stay in
              place.
            </p>
            <details>
              <summary className="cursor-pointer font-medium">
                Manage custom rules or connections
              </summary>
              <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-2 text-accent-text">
                {[
                  ['pronunciation', 'Pronunciation rules'],
                  ['dialogue', 'Dialogue tags'],
                  ['lan', 'Phones & tablets'],
                  ['audiobookshelf', 'Audiobookshelf'],
                  ['speech-api', 'Speech API'],
                ].map(([id, label]) => (
                  <li key={id}>
                    <Link
                      to={'/settings#' + id}
                      className="underline"
                      onClick={() => setOpen(false)}
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
            {save.isError ? <FailureBanner error={save.error} /> : null}
          </div>
        }
        confirmLabel="Restore defaults"
        destructive={false}
        busy={save.isPending}
        onConfirm={confirm}
      />
    </div>
  );
}
