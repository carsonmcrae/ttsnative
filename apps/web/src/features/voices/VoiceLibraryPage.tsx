// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Browse, compare and choose voices.
 * Scope: Search, metadata filters and sorting, a shared comparison passage so every preview says
 *   the same thing, voice cards with previews, and setting the reading voice
 *   (applied to the player immediately and saved as the default); blending built-in voices into a
 *   new one (BlendVoices); the full credits of every voice source, once (VoiceCredits).
 * Does NOT belong: Creating custom voices (Voice Studio).
 */
import { SpeechWait } from '@/features/engines/Startup';
import { AudioLines, Mic } from 'lucide-react';
import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { reportError } from '@/lib/errorReports';
import { describeError } from '@/api/client';
import { usePreferences, useVoices } from '@/api/queries';
import type { VoiceInfo } from '@/api/types';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Banner, EmptyState, Skeleton, StatusRegion } from '@/components/ui/Feedback';
import { Field, Textarea } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/Layout';
import { useToast } from '@/components/ui/Toast';
import { DefaultVoicesBanner } from '@/features/engines/EngineSetup';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { useReadingVoice } from '@/features/player/useReadingVoice';
import { BlendVoices } from './BlendVoices';
import { useVoicePreview } from './useVoicePreview';
import { VoiceCard } from './VoiceCard';
import {
  DEFAULT_VOICE_FILTERS,
  filterVoices,
  readVoiceFavorites,
  saveVoiceFavorites,
  sortVoices,
  voiceSource,
} from './voiceCatalog';
import type { VoiceSort } from './voiceCatalog';
import { VoiceCatalogControls } from './VoiceCatalogControls';
import { VoiceCredits } from './VoiceCredits';

/** Loading, error and no-match states around the voice grid. */
function VoiceResults({
  voices,
  shown,
  children,
}: Readonly<{ voices: ReturnType<typeof useVoices>; shown: number; children: ReactNode }>) {
  if (voices.isPending) {
    return (
      <StatusRegion
        label="Loading voices"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
      >
        {[0, 1, 2, 3, 4, 5].map((key) => (
          <Skeleton key={key} className="h-40" />
        ))}
      </StatusRegion>
    );
  }
  if (voices.isError) {
    return (
      <Banner
        tone="error"
        title="Couldn't load voices"
        report={reportError(voices.error, 'query')}
        action={
          <Button size="sm" onClick={() => void voices.refetch()}>
            Retry
          </Button>
        }
      >
        {describeError(voices.error)}
      </Banner>
    );
  }
  if (shown === 0) {
    return (
      <EmptyState icon={<AudioLines size={26} />} title="No voices match these filters">
        Clear a filter or try another search.
      </EmptyState>
    );
  }
  return children;
}

function OptionalVoicesNotice() {
  return (
    <div className="mb-4">
      <Banner title="Optional Piper voices" tone="info">
        {onThisComputer() ? (
          <>
            Install a Piper voice pack in Engines &amp; models to preview and use its voices.
            <div className="mt-2">
              <Link to="/settings#engines" className={buttonClasses('secondary', 'sm')}>
                Open Engines &amp; models
              </Link>
            </div>
          </>
        ) : (
          'Install a Piper voice pack on the computer running TTSNative to use its voices here.'
        )}
      </Banner>
    </div>
  );
}

export default function VoiceLibraryPage() {
  const [params] = useSearchParams();
  const language = params.get('language') ?? DEFAULT_VOICE_FILTERS.language;
  return <VoiceLibraryContent key={language} language={language} focused={params.get('voice')} />;
}

function VoiceLibraryContent({
  language,
  focused,
}: Readonly<{ language: string; focused: string | null }>) {
  const voices = useVoices();
  const preferences = usePreferences();
  const reading = useReadingVoice();
  const preview = useVoicePreview();
  const toast = useToast();
  const [filters, setFilters] = useState({ ...DEFAULT_VOICE_FILTERS, language });
  const [favorites, setFavorites] = useState(readVoiceFavorites);
  const [sort, setSort] = useState<VoiceSort>('catalog');
  const [passage, setPassage] = useState('');
  const all = useMemo(() => voices.data ?? [], [voices.data]);
  const shown = useMemo(
    () =>
      focused
        ? all.filter(({ id }) => id === focused)
        : sortVoices(filterVoices(all, filters, favorites), sort),
    [all, filters, favorites, sort, focused],
  );
  const defaultVoice = reading.current;

  const toggleFavorite = (voiceId: string) => {
    const next = new Set(favorites);
    if (!next.delete(voiceId)) next.add(voiceId);
    setFavorites(next);
    saveVoiceFavorites(next);
  };

  const use = (voice: VoiceInfo) => {
    reading.choose(voice.id);
    toast.notify('success', `${voice.name} is now your reading voice`);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
      <PageHeader
        title="Voices"
        description="Preview voices and compare them using your own passage. Everything is generated on this computer."
        actions={
          <div className="flex flex-wrap items-start gap-2">
            <BlendVoices voices={all} />
            <Link to="/studio" className={buttonClasses('secondary')}>
              <Mic size={16} /> Create your own voice
            </Link>
          </div>
        }
      />
      <DefaultVoicesBanner />
      {focused ? (
        <Link to="/voices" className={buttonClasses('secondary', 'sm')}>
          Show all voices
        </Link>
      ) : null}
      {all.some((voice) => voiceSource(voice) === 'optional' && !voice.available) ? (
        <OptionalVoicesNotice />
      ) : null}
      <div className="mb-6 grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)]">
        <VoiceCatalogControls
          all={all}
          filters={filters}
          sort={sort}
          setFilters={setFilters}
          setSort={setSort}
        />
        <Field
          label="Comparison passage"
          hint="Leave empty to use the standard sample. Up to 400 characters."
        >
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              maxLength={400}
              value={passage}
              onChange={(event) => setPassage(event.target.value)}
              placeholder="The lighthouse keeper climbed the spiral stairs…"
              className="min-h-24 font-serif xl:min-h-32"
            />
          )}
        </Field>
      </div>

      {preview.state.status === 'loading' ? (
        <SpeechWait engineId={all.find((v) => v.id === preview.state.voiceId)?.engineId} />
      ) : null}
      <VoiceResults voices={voices} shown={shown.length}>
        <p className="mb-3 text-[13px] text-muted" aria-live="polite">
          Showing {shown.length} of {all.length} voices. Grades come from the model provider.
        </p>
        {/* grid-cols-1, not the implicit auto column, so a card's no-wrap line can't widen it past a 320 px screen */}
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((voice) => (
            <VoiceCard
              key={voice.id}
              voice={voice}
              isDefault={voice.id === defaultVoice}
              isFavorite={favorites.has(voice.id)}
              previewStatus={preview.state.voiceId === voice.id ? preview.state.status : 'idle'}
              previewError={
                preview.state.error?.voiceId === voice.id ? preview.state.error.message : undefined
              }
              onPreview={() => void preview.play(voice.id, passage, preferences.data?.pace ?? 1)}
              onStop={preview.stop}
              onUse={() => use(voice)}
              onFavorite={() => toggleFavorite(voice.id)}
            />
          ))}
        </ul>
      </VoiceResults>
      <VoiceCredits voices={all} />
    </div>
  );
}
