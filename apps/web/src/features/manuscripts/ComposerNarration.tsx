// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Listen to a saved manuscript revision without leaving the writing surface.
 * Scope: Creating a reading copy and turning it over to the normal app player and Reader.
 * Does NOT belong: Playback, speech generation, or applying narration changes to authored text.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AudioLines } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, describeError } from '@/api/client';
import { keys, useVoices } from '@/api/queries';
import type { DocumentDetail, SectionContent } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { usePlayer } from '@/features/player/PlayerProvider';
import { VoicePicker } from '@/features/player/VoicePicker';
import { Field, Select } from '@/components/ui/Field';
import type { Manuscript, ManuscriptChapter } from './manuscriptData';

interface PreviewRequest {
  revision: number;
  chapterId: string | undefined;
  position: string;
  voice: string | undefined;
}

function ChapterChoice({
  chapters,
  value,
  onChange,
}: Readonly<{
  chapters: ManuscriptChapter[];
  value: string;
  onChange: (value: string) => void;
}>) {
  if (chapters.length <= 1) return null;
  return (
    <Field label="Chapter to listen to">
      {({ id }) => (
        <Select id={id} value={value} onChange={(event) => onChange(event.currentTarget.value)}>
          <option value="current">Current chapter</option>
          {chapters.map(({ id, title }, index) => (
            <option key={id} value={id}>
              {index + 1}. {title}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function SaveAndListen({
  dirty,
  save,
  play,
  disabled,
}: Readonly<{
  dirty: boolean;
  save: (() => Promise<Manuscript>) | undefined;
  play: (revision: number) => void;
  disabled: boolean;
}>) {
  if (!dirty || !save) return null;
  return (
    <Button
      size="sm"
      disabled={disabled}
      onClick={() =>
        void save()
          .then((item) => play(item.revision))
          .catch(() => undefined)
      }
    >
      Save and listen
    </Button>
  );
}

function canPreview(busy: boolean, ready: boolean, text: string) {
  return !busy && ready && Boolean(text.trim());
}

export function ComposerNarration({
  saved,
  chapter,
  dirty,
  busy,
  saveForPreview,
}: Readonly<{
  saved: Manuscript;
  chapter: ManuscriptChapter;
  dirty: boolean;
  busy: boolean;
  saveForPreview?: (() => Promise<Manuscript>) | undefined;
}>) {
  const { controller, preferencesReady, state } = usePlayer();
  const client = useQueryClient();
  const voices = useVoices();
  const [voice, setVoice] = useState<string>();
  const [position, setPosition] = useState('beginning');
  const [listenChapter, setListenChapter] = useState('current');
  const [preview, setPreview] = useState<{ id: string; revision: number } | null>(null);
  const openCopy = useMutation({
    mutationFn: async ({ revision, chapterId, position }: PreviewRequest) => {
      const copy = await api<DocumentDetail>('/api/manuscripts/' + saved.id + '/read', {
        method: 'POST',
        query: { expected_revision: revision, chapter_id: chapterId, authoring_preview: true },
      });
      if (position !== 'text' || !copy.sections[0]) return { copy, start: 0 };
      const section = await api<SectionContent>(
        `/api/documents/${copy.id}/sections/${copy.sections[0].index}`,
      );
      return { copy, start: section.segments.find(({ kind }) => kind !== 'heading')?.index ?? 0 };
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.documents, exact: true });
    },
  });
  const play = (chapterId: string | undefined, revision = saved.revision) => {
    openCopy.mutate(
      { revision, chapterId, position, voice },
      {
        onSuccess: ({ copy, start }, { revision, voice }) => {
          setPreview({ id: copy.id, revision });
          if (voice && voice !== controller.getState().voiceId) {
            controller.unload();
            void controller.setVoice(voice);
          }
          void controller.load(copy, start, true);
        },
      },
    );
  };
  const disabled = dirty || busy || !preferencesReady || openCopy.isPending;
  const hasManuscriptText = saved.chapters.some(({ text }) => text.trim());
  const target =
    (listenChapter === 'current'
      ? chapter
      : saved.chapters.find(({ id }) => id === listenChapter)) ?? chapter;
  const stale = Boolean(preview && (dirty || preview.revision !== saved.revision));
  const listeningVoices = voices.data;

  return (
    <div className="flex flex-col gap-1">
      <div
        className="flex flex-wrap items-center gap-2"
        aria-label="Narration preview"
        role="group"
      >
        {listeningVoices?.some(({ available }) => available) ? (
          <Field label="Listening voice">
            {({ id }) => (
              <VoicePicker
                triggerId={id}
                voices={listeningVoices}
                value={voice ?? state.voiceId}
                onChange={setVoice}
              />
            )}
          </Field>
        ) : null}
        <Field label="Start preview at">
          {({ id }) => (
            <Select
              id={id}
              value={position}
              onChange={(event) => setPosition(event.currentTarget.value)}
            >
              <option value="beginning">Beginning</option>
              <option value="text">First sentence after the heading</option>
            </Select>
          )}
        </Field>
        <ChapterChoice
          chapters={saved.chapters}
          value={listenChapter}
          onChange={setListenChapter}
        />
        <Button
          size="sm"
          icon={<AudioLines size={15} />}
          disabled={disabled || !target.text.trim()}
          loading={openCopy.isPending && openCopy.variables.chapterId !== undefined}
          onClick={() => play(target.id)}
        >
          Listen to saved chapter
        </Button>
        <SaveAndListen
          dirty={dirty}
          save={saveForPreview}
          play={(revision) => play(target.id, revision)}
          disabled={!canPreview(busy, preferencesReady, target.text)}
        />
        <Button
          size="sm"
          disabled={disabled || !hasManuscriptText}
          loading={openCopy.isPending && openCopy.variables.chapterId === undefined}
          onClick={() => play(undefined)}
        >
          Listen to saved manuscript
        </Button>
        {preview ? (
          <Link
            className="rounded-sm text-sm text-accent-text underline"
            to={'/read/' + preview.id}
          >
            Open preview in Reader
          </Link>
        ) : null}
      </div>
      <StatusRegion className="text-xs text-muted">
        {preview ? 'Preview uses saved version ' + preview.revision.toLocaleString() + '.' : null}
        {stale ? ' Your latest changes are newer than this preview.' : null}
        {dirty ? ' Save changes to start a new preview.' : null}
      </StatusRegion>
      {openCopy.isError ? <Banner tone="error">{describeError(openCopy.error)}</Banner> : null}
    </div>
  );
}
