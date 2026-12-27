// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Open the reading settings for the viewed section and choose a bundled book's preset.
 * Scope: The device remembers whether the settings are expanded. For a bundled book, choosing a
 *   mode applies or removes the preset's components. Choosing an optional track or narrator updates
 *   the player. Section cast, actual music and effect placements come from the viewed section.
 * Does NOT belong: Playback, changing individual sentence styles and cast assignments.
 */
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { useState } from 'react';
import {
  useApplyReadingPreset,
  useReadingPreset,
  useRemoveReadingPreset,
} from '@/api/presetQueries';
import { useVoices } from '@/api/queries';
import type { PresetComponent, ReadingPreset, VoiceInfo } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { StatusRegion } from '@/components/ui/Feedback';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { OptionList } from '@/components/ui/Menu';
import { TRACKS } from '@/features/music/library';
import { readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';
import { useMusic } from '@/features/music/MusicProvider';
import type { MusicSession } from '@/features/music/session';
import { SectionReadingDetails } from './SectionReadingDetails';
import { voiceLabel } from './StyleSentencesDialog';

const OPEN_KEY = 'ttsnative.reader.reading-settings-open';
type Experience = 'standard' | 'voices' | 'immersive';
const LABELS: Record<Experience, string> = {
  standard: 'Standard',
  voices: 'Multi-voice',
  immersive: 'Immersive',
};
type PresetMusic = NonNullable<ReadingPreset['music']>;
const VOICE_PARTS: readonly PresetComponent[] = ['narrator', 'characters', 'speakers'];
const IMMERSIVE_PARTS: ReadonlySet<PresetComponent> = new Set(['effects', 'music']);

/** Which experience the applied components amount to. */
function currentExperience(preset: ReadingPreset): Experience {
  const applied = preset.components.filter((c) => c.applied).map((c) => c.name);
  if (applied.some((name) => IMMERSIVE_PARTS.has(name))) return 'immersive';
  return applied.length ? 'voices' : 'standard';
}

/** A radio label that never breaks across lines; the hint beside it may wrap on a phone. */
const name = (text: string): ReactNode => <span className="whitespace-nowrap">{text}</span>;

const trackOf = (music: PresetMusic) => TRACKS.find((track) => track.id === music.trackId);

/** Choose the recommended track and level on this device; music stays off until the reader turns it on. */
function acceptTrack(session: MusicSession, music: PresetMusic): void {
  if (!trackOf(music)) return;
  session.selectTrack(music.trackId);
  session.setVolume(music.volume);
}

/** The recommended track, with a way to choose it unless the player has it already. */
function RecommendedTrack({ music }: Readonly<{ music: PresetMusic }>) {
  const { music: session, state } = useMusic();
  const track = trackOf(music);
  if (!track) return <span>The recommended track isn't in this version's music library.</span>;
  if (state.trackId === track.id && state.volume === music.volume) {
    return (
      <span>
        {track.title} is recommended at {music.volume}%.{' '}
        <span className="text-subtle">Chosen in the player.</span>
      </span>
    );
  }
  return (
    <>
      <span>
        {track.title} is recommended at {music.volume}%.
      </span>
      <Button variant="ghost" size="sm" onClick={() => acceptTrack(session, music)}>
        Use this track
      </Button>
    </>
  );
}

function MusicRecommendation({ music }: Readonly<{ music: PresetMusic }>) {
  return (
    <div>
      <dt className="text-muted">Book music recommendation</dt>
      <dd>
        <div className="flex flex-wrap items-center gap-2">
          <RecommendedTrack music={music} />
        </div>
        <p className="text-xs text-subtle">
          {music.note ? `${music.note} ` : ''}Music stays off until you turn it on in the player.
        </p>
      </dd>
    </div>
  );
}

function NarratorRecommendation({
  narrator,
  label,
  onVoice,
}: Readonly<{
  narrator: ReadingPreset['narrator'];
  label: (id: string) => string;
  onVoice: (id: string) => void;
}>) {
  if (!narrator) return null;
  const voiceId = narrator.chosen;
  return (
    <div>
      <dt className="text-muted">Suggested reading voice</dt>
      <dd className="flex flex-wrap items-center gap-2">
        <span>{voiceId ? label(voiceId) : 'not installed here'}</span>
        {voiceId ? (
          <Button variant="ghost" size="sm" onClick={() => onVoice(voiceId)}>
            Use this voice
          </Button>
        ) : null}
      </dd>
    </div>
  );
}

function currentOrStandard(report: ReadingPreset | null | undefined) {
  return report ? currentExperience(report) : 'standard';
}

export function ReadingExperience({
  documentId,
  bundledWorkId,
  displaySettings,
  onChanged,
  onVoice,
  ...sectionDetails
}: Readonly<
  Omit<ComponentProps<typeof SectionReadingDetails>, 'voiceName'> & {
    bundledWorkId: string | null | undefined;
    displaySettings?: ReactNode;
    onChanged: () => void;
    onVoice: (voiceId: string) => void;
  }
>) {
  const preset = useReadingPreset(documentId, Boolean(bundledWorkId));
  const { music: session } = useMusic();
  const voices = useVoices();
  const apply = useApplyReadingPreset(documentId);
  const remove = useRemoveReadingPreset(documentId);
  const [pendingMode, setPendingMode] = useState<Experience>();
  const [expanded, setExpanded] = useState(() => readDeviceSetting(OPEN_KEY) === true);
  const report = preset.data;
  const offered = report?.components ?? [];
  const voiceParts = VOICE_PARTS.filter((part) => offered.some((c) => c.name === part));
  const immersiveReady =
    offered.some((c) => IMMERSIVE_PARTS.has(c.name)) && offered.every((c) => c.available);
  const busy = pendingMode !== undefined;
  const active = currentOrStandard(report);
  const summary = report ? LABELS[active] : sectionDetails.section.title;
  const known = new Map<string, VoiceInfo>((voices.data ?? []).map((voice) => [voice.id, voice]));
  const label = (voiceId: string) => {
    const voice = known.get(voiceId);
    return voice ? voiceLabel(voice) : voiceId;
  };
  // The native radio group emits changes only for a new choice and is disabled while saving.
  const choose = (experience: Experience, current: ReadingPreset) => {
    setPendingMode(experience);
    apply.reset();
    remove.reset();
    const done = {
      onSuccess: () => {
        if (experience === 'immersive' && current.music) acceptTrack(session, current.music);
        onChanged();
      },
      onSettled: () => setPendingMode(undefined),
    };
    if (experience === 'standard') remove.mutate(undefined, done);
    else apply.mutate(experience === 'voices' ? [...voiceParts] : offered.map((c) => c.name), done);
  };
  const options: { value: Experience; label: ReactNode; hint: string }[] = [
    { value: 'standard', label: name(LABELS.standard), hint: 'Your reading voice throughout.' },
    { value: 'voices', label: name(LABELS.voices), hint: 'Each character in their own voice.' },
  ];
  if (immersiveReady)
    options.push({
      value: 'immersive',
      label: name(LABELS.immersive),
      hint: 'Voices, sound effects and music.',
    });
  const error = apply.error ?? remove.error;

  return (
    <section
      aria-label="Reading experience"
      className="mb-6 rounded-[var(--radius)] border border-line bg-surface text-sm"
    >
      <details
        className="group"
        open={expanded}
        onToggle={(event) => {
          setExpanded(event.currentTarget.open);
          saveDeviceSetting(OPEN_KEY, event.currentTarget.open);
        }}
      >
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius)] px-4 py-3 focus-visible:outline-2 focus-visible:outline-accent">
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span className="font-semibold">Reading settings</span>
          <span className="min-w-0 flex-1 text-xs wrap-anywhere text-muted">
            {pendingMode ? `Preparing ${LABELS[pendingMode]}…` : summary}
          </span>
          <ChevronDown
            size={16}
            aria-hidden="true"
            className="shrink-0 text-muted group-open:rotate-180 motion-safe:transition-transform"
          />
        </summary>
        <div className="border-t border-line px-4 pt-3 pb-4 motion-safe:animate-[ltts-fade-in_160ms_ease-out]">
          {expanded ? displaySettings : null}
          {report ? (
            <>
              <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <p className="mb-1 text-xs font-medium text-muted">Entire book</p>
                  <h2 className="font-semibold wrap-anywhere">{report.title}</h2>
                  <p className="mt-1 leading-relaxed text-muted">{report.summary}</p>
                </div>
                <OptionList
                  options={options}
                  value={pendingMode ?? active}
                  disabled={busy}
                  onSelect={(mode) => choose(mode, report)}
                  label="Reading experience"
                />
              </div>
              <StatusRegion label="Reading mode" className="mt-2 min-h-5 text-xs text-muted">
                {pendingMode ? `Preparing ${LABELS[pendingMode]}…` : null}
              </StatusRegion>
              {error ? (
                <div className="mt-3">
                  <FailureBanner error={error} />
                </div>
              ) : null}
              <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                <NarratorRecommendation
                  narrator={report.narrator}
                  label={label}
                  onVoice={onVoice}
                />
                {report.music ? <MusicRecommendation music={report.music} /> : null}
              </dl>
              {report.editionMatches ? null : (
                <p className="mt-2 text-xs text-subtle">
                  This copy is a different edition from the one the experience was made for, so only
                  sentences that match it exactly are used.
                </p>
              )}
              {offered
                .filter((c) => !c.available)
                .map((c) => (
                  <p key={c.name} className="mt-2 text-xs text-subtle">
                    {c.note}
                  </p>
                ))}
            </>
          ) : null}
          {expanded ? (
            <SectionReadingDetails
              key={sectionDetails.section.index}
              {...sectionDetails}
              documentId={documentId}
              voiceName={label}
            />
          ) : null}
        </div>
      </details>
    </section>
  );
}
