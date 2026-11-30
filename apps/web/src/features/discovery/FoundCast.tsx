// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Open an exact saved cast from a global search result.
 * Scope: Show names, aliases and assigned voices in the selected preset.
 * Does NOT belong: Applying the cast to a particular book.
 */
import { Link } from 'react-router';
import { useVoices } from '@/api/queries';
import { useCastPresets } from '@/api/stylingQueries';
import { buttonClasses } from '@/components/ui/Button';
import { StatusRegion } from '@/components/ui/Feedback';

export function FoundCast({ presetId }: Readonly<{ presetId: string }>) {
  const presets = useCastPresets();
  const voices = useVoices();
  const cast = presets.data?.find(({ id }) => id === presetId);
  return (
    <section aria-label="Selected saved cast" className="mb-4 rounded-md border border-line p-4">
      {presets.isPending ? <StatusRegion>Loading the saved cast…</StatusRegion> : null}
      {!presets.isPending && !cast ? (
        <StatusRegion>This saved cast is unavailable.</StatusRegion>
      ) : null}
      {cast ? (
        <>
          <h2 className="text-base font-semibold">{cast.name}</h2>
          <p className="my-2 text-sm text-muted">
            To apply this cast, open the book and choose Voices &amp; effects, then Saved casts.
          </p>
          <ul className="mb-3 grid gap-2 text-sm sm:grid-cols-2">
            {Object.entries(cast.characters).map(([character, voice]) => (
              <li key={character}>
                {character} · {voices.data?.find(({ id }) => id === voice)?.name ?? voice}
              </li>
            ))}
            {Object.entries(cast.aliases ?? {}).map(([alias, character]) => (
              <li key={alias}>
                {alias} → {character}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <Link to="/library" className={buttonClasses('secondary', 'sm')}>
        Close saved cast
      </Link>
    </section>
  );
}
