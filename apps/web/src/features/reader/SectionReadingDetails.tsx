// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Show the voices and audio that apply to the viewed section, with passage navigation.
 * Scope: Section cast, sound placements, and sentence overrides. The device music choice applies
 *   throughout the document unless a media assignment changes it for this section.
 * Does NOT belong: Applying book presets or controlling playback.
 */
import { ArrowDownRight } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useSection } from '@/api/queries';
import { useSectionCharacters } from '@/api/stylingQueries';
import type { SectionCharacter, SectionOut, SegmentOut, SfxEffect, SfxSound } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { StatusRegion } from '@/components/ui/Feedback';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { useAssignedMedia, type ImportedMedia } from '@/features/imported-media/queries';
import { TRACKS } from '@/features/music/library';
import { useMusic } from '@/features/music/MusicProvider';
import { useSoundEffects, useSoundLibrary } from '@/features/sfx/queries';
import { useSfx } from '@/features/sfx/SfxProvider';
import { pluralize } from '@/lib/format';

interface Passage {
  id: string | number;
  index: number;
  description?: string;
}

interface PassageLocation {
  section: SectionOut;
  page: number | undefined;
  segments: ReadonlyMap<number, SegmentOut>;
  onJump: (index: number) => void;
}

const PAGE_SIZE = 8;

function PassageList({
  label,
  items,
  location,
}: Readonly<{ label: string; items: readonly Passage[]; location: PassageLocation }>) {
  const [page, setPage] = useState(0);
  const { section, page: originalPage, segments, onJump } = location;
  const lastPage = Math.max(0, Math.ceil(items.length / PAGE_SIZE) - 1);
  const visiblePage = Math.min(page, lastPage);
  const start = visiblePage * PAGE_SIZE;
  return (
    <>
      <ul aria-label={label} className="mt-2 divide-y divide-line rounded-md border border-line">
        {items.slice(start, start + PAGE_SIZE).map(({ id, index, description }) => (
          <li key={id}>
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => onJump(index)}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {description ? description + ' · ' : ''}
                  Sentence {index - section.startSegment + 1}
                  {originalPage === undefined ? '' : ' · Original page ' + originalPage}
                </span>{' '}
                <span className="line-clamp-2 text-xs text-muted">{segments.get(index)?.text}</span>
              </span>
              <ArrowDownRight size={14} className="shrink-0 text-muted" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {lastPage > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={visiblePage === 0}
            onClick={() => setPage(visiblePage - 1)}
          >
            Previous passages
          </Button>
          <StatusRegion className="text-xs text-muted">
            {start + 1}–{Math.min(start + PAGE_SIZE, items.length)} of {items.length}
          </StatusRegion>
          <Button
            variant="ghost"
            size="sm"
            disabled={visiblePage === lastPage}
            onClick={() => setPage(visiblePage + 1)}
          >
            Next passages
          </Button>
        </div>
      ) : null}
    </>
  );
}

function SectionCast({
  characters,
  dialogueVoice,
  voiceName,
  location,
}: Readonly<{
  characters: readonly SectionCharacter[];
  dialogueVoice: string;
  voiceName: (id: string) => string;
  location: PassageLocation;
}>) {
  const [selected, setSelected] = useState<string>();
  const listId = useId();
  const character = characters.find(({ name }) => name === selected);
  const items = character?.indexes
    .filter((index) => location.segments.has(index))
    .map((index) => ({ id: index, index }));
  if (!characters.length) return <p className="text-muted">No named dialogue in this section.</p>;
  return (
    <>
      <ul aria-label="Characters in this section" className="flex flex-wrap gap-2">
        {characters.map(({ name, indexes, voiceId }) => (
          <li key={name} className="max-w-full">
            <Button
              size="sm"
              variant={selected === name ? 'primary' : 'secondary'}
              className="h-auto min-h-9 text-left whitespace-normal"
              aria-expanded={selected === name}
              aria-controls={listId}
              onClick={() => setSelected(selected === name ? undefined : name)}
            >
              {name} · {pluralize(indexes.length, 'line')} ·{' '}
              {voiceId ? voiceName(voiceId) : dialogueVoice}
            </Button>
          </li>
        ))}
      </ul>
      <div id={listId}>
        {character && items?.length ? (
          <PassageList
            key={character.name}
            label={character.name + ' dialogue'}
            items={items}
            location={location}
          />
        ) : null}
      </div>
    </>
  );
}

function sectionDialogue(
  cast: ReturnType<typeof useSectionCharacters>,
  text: ReturnType<typeof useSection>,
  dialogueVoiceId: string | null | undefined,
  voiceName: (id: string) => string,
  location: PassageLocation,
) {
  if (cast.isError || text.isError)
    return (
      <FailureBanner error={cast.error ?? text.error} title="Couldn't load section dialogue." />
    );
  if (cast.isFetching || text.isFetching || !cast.data)
    return <StatusRegion className="text-muted">Loading section dialogue…</StatusRegion>;
  return (
    <SectionCast
      characters={cast.data}
      dialogueVoice={dialogueVoiceId ? voiceName(dialogueVoiceId) : 'Reading voice'}
      voiceName={voiceName}
      location={location}
    />
  );
}

interface SectionReadingProps {
  documentId: string;
  section: SectionOut;
  originalPage: number | undefined;
  playerHasDocument: boolean;
  narratorId: string;
  dialogueVoiceId: string | null | undefined;
  voiceName: (id: string) => string;
  styled: ReadonlyMap<number, string>;
  skipped: ReadonlySet<number>;
  onJump: (index: number) => void;
}

export function SectionReadingDetails(props: Readonly<SectionReadingProps>) {
  const {
    documentId,
    section,
    originalPage,
    narratorId,
    dialogueVoiceId,
    voiceName,
    styled,
    skipped,
    onJump,
  } = props;
  const titleId = useId();
  const text = useSection(documentId, section.index);
  const cast = useSectionCharacters(documentId, section.index);
  const segments = useMemo(
    () => new Map(text.data?.segments.map((segment) => [segment.index, segment])),
    [text.data],
  );
  const location = { section, page: originalPage, segments, onJump };
  const overrides = useMemo(() => {
    const items: Passage[] = [];
    for (const index of segments.keys()) {
      const description = [
        styled.get(index),
        skipped.has(index) ? 'Skipped when reading aloud' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      if (description) items.push({ id: index, index, description });
    }
    return items;
  }, [segments, styled, skipped]);

  return (
    <section aria-labelledby={titleId} className="mt-4 space-y-3 border-t border-line pt-3">
      <div>
        <h2 id={titleId} className="font-semibold wrap-anywhere">
          This section · {section.title}
        </h2>
        <p className="mt-1 text-muted">
          Reading voice · {narratorId ? voiceName(narratorId) : 'Default reading voice'}
        </p>
      </div>
      {sectionDialogue(cast, text, dialogueVoiceId, voiceName, location)}
      <SectionAudio
        documentId={documentId}
        location={location}
        playerHasDocument={props.playerHasDocument}
        textReady={text.isSuccess && !text.isFetching}
      />
      {overrides.length && !text.isFetching ? (
        <details>
          <summary className="cursor-pointer font-medium">
            {pluralize(overrides.length, 'sentence')} with reading overrides
          </summary>
          <PassageList
            label="Reading overrides in this section"
            items={overrides}
            location={location}
          />
        </details>
      ) : null}
    </section>
  );
}

type SectionAudioProps = Readonly<{
  documentId: string;
  location: PassageLocation;
  playerHasDocument: boolean;
  textReady: boolean;
}>;

function SectionAudio({ documentId, location, playerHasDocument, textReady }: SectionAudioProps) {
  const imported = useAssignedMedia(documentId, location.section.index);
  return (
    <div className="space-y-3">
      <SectionMusic
        media={imported.music}
        scope={imported.musicScope}
        playerHasDocument={playerHasDocument}
        loading={imported.isLoading}
        error={imported.error}
      />
      <SectionEffects
        documentId={documentId}
        location={location}
        textReady={textReady}
        imported={imported}
      />
    </div>
  );
}

function SectionMusic({
  media,
  scope,
  playerHasDocument,
  loading,
  error,
}: Readonly<{
  media: ImportedMedia | undefined;
  scope: number | null | undefined;
  playerHasDocument: boolean;
  loading: boolean;
  error: unknown;
}>) {
  const { state } = useMusic();
  const track = TRACKS.find(({ id }) => id === state.trackId)?.title;
  const source = scope === null ? 'Book assignment' : 'Section assignment';

  let details;
  if (loading) details = <StatusRegion className="text-muted">Loading section music…</StatusRegion>;
  else if (error) details = <FailureBanner error={error} title="Couldn't load section music." />;
  else
    details = (
      <p className="text-muted">
        {media?.name ?? track ?? 'No track selected'} ·{' '}
        {playerHasDocument && state.enabled ? 'On' : 'Off'} · {state.volume}% mixer volume
        {media ? ' · ' + source + ' at ' + media.volume + '%' : ' · Device choice'}
        {media && !media.available ? ' · Audio unavailable' : ''}
      </p>
    );
  return (
    <div>
      <h3 className="font-medium">Background music</h3>
      {details}
    </div>
  );
}

function soundPassages(
  effects: readonly SfxEffect[],
  sounds: readonly SfxSound[],
  start: number,
  segments: ReadonlyMap<number, SegmentOut>,
): Passage[] {
  const names = new Map(sounds.map((sound) => [sound.id, sound.name]));
  return effects.flatMap((effect) => {
    const index = Math.max(effect.segmentIndex, start);
    if (
      effect.status !== 'accepted' ||
      index > (effect.untilSegment ?? effect.segmentIndex) ||
      !segments.has(index)
    )
      return [];
    const name = names.get(effect.soundId) ?? effect.soundId;
    const status = effect.enabled ? 'Enabled' : 'Disabled';
    const review = effect.stale ? ' · Needs review' : '';
    const continuation = index === effect.segmentIndex ? '' : ' · Continues from previous section';
    return [{ id: effect.id, index, description: name + ' · ' + status + review + continuation }];
  });
}

function assignedEffect(
  { effect, effectScope }: ReturnType<typeof useAssignedMedia>,
  section: SectionOut,
): Passage | undefined {
  if (!effect || effectScope !== section.index) return undefined;
  const availability = effect.available ? '' : ' · Audio unavailable';
  return {
    id: effect.id,
    index: section.startSegment,
    description: effect.name + ' · Section assignment at ' + effect.volume + '%' + availability,
  };
}

function SectionEffects({
  documentId,
  location,
  textReady,
  imported,
}: Omit<SectionAudioProps, 'playerHasDocument'> & {
  imported: ReturnType<typeof useAssignedMedia>;
}) {
  const { section, segments } = location;
  const { state } = useSfx();
  const placements = useSoundEffects(documentId);
  const library = useSoundLibrary(Boolean(placements.data?.effects?.length));
  const enabled = state.documentId === documentId && state.enabled;
  const effects = useMemo(
    () =>
      soundPassages(
        placements.data?.effects ?? [],
        library.data?.sounds ?? [],
        section.startSegment,
        segments,
      ),
    [placements.data, library.data, section.startSegment, segments],
  );
  const { effect, effectScope } = imported;
  const assignment = assignedEffect(imported, section);
  const shown = assignment && textReady ? [assignment, ...effects] : effects;
  const loading = imported.isLoading || placements.isFetching;
  const error = imported.error ?? placements.error;
  let summary;
  if (loading)
    summary = <StatusRegion className="text-muted">Loading section effects…</StatusRegion>;
  else if (error)
    summary = <FailureBanner error={error} title="Couldn't load all section effects." />;
  else if (textReady && !shown.length && !effect)
    summary = <p className="text-muted">No sound effects placed in this section.</p>;

  return (
    <div>
      <h3 className="font-medium">Sound effects · {enabled ? 'On' : 'Off'}</h3>
      {effect && effectScope === null ? (
        <p className="text-muted">
          {effect.name} · Book assignment at {effect.volume}%
          {effect.available ? '' : ' · Audio unavailable'}
        </p>
      ) : null}
      {summary}
      {textReady && shown.length > 0 && !placements.isFetching ? (
        <PassageList
          label="Sound effect placements in this section"
          items={shown}
          location={location}
        />
      ) : null}
    </div>
  );
}
