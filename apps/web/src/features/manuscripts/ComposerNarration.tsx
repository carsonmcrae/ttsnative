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

export function ComposerNarration({
  saved,
  chapter,
  dirty,
  busy,
}: Readonly<{
  saved: Manuscript;
  chapter: ManuscriptChapter;
  dirty: boolean;
  busy: boolean;
}>) {
  const { controller, preferencesReady, state } = usePlayer();
  const client = useQueryClient();
  const voices = useVoices();
  const [voice, setVoice] = useState<string>();
  const [position, setPosition] = useState('beginning');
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
  const play = (chapterId: string | undefined) => {
    openCopy.mutate(
      { revision: saved.revision, chapterId, position, voice },
      {
        onSuccess: ({ copy, start }, { revision, voice }) => {
          setPreview({ id: copy.id, revision });
          if (voice && voice !== controller.getState().voiceId) {
            controller.pause();
            void controller.setVoice(voice).then(() => controller.load(copy, start, true));
            return;
          }
          void controller.load(copy, start, true);
        },
      },
    );
  };
  const disabled = dirty || busy || !preferencesReady || openCopy.isPending;
  const hasManuscriptText = saved.chapters.some(({ text }) => text.trim());
  const stale = Boolean(preview && (dirty || preview.revision !== saved.revision));

  return (
    <div className="flex flex-col gap-1">
      <div
        className="flex flex-wrap items-center gap-2"
        aria-label="Narration preview"
        role="group"
      >
        {voices.data?.some(({ available }) => available) ? (
          <Field label="Listening voice">
            {({ id }) => (
              <VoicePicker
                triggerId={id}
                voices={voices.data ?? []}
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
        <Button
          size="sm"
          icon={<AudioLines size={15} />}
          disabled={disabled || !chapter.text.trim()}
          loading={openCopy.isPending && openCopy.variables.chapterId !== undefined}
          onClick={() => play(chapter.id)}
        >
          Listen to saved chapter
        </Button>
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
