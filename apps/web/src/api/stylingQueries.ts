// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: TanStack Query hooks for how a document's sentences are read.
 * Scope: Reading a document's styling (voices, effects, sounds, styles, takes, pauses, the dialogue
 *   voice and its revision) and changing it; choosing the dialogue voice and whether quoted speech in
 *   narration is voiced apart; the characters dialogue tags name and their voices; saved casts;
 *   and candidate takes of one sentence. Each answer replaces the cached data (a skip changes the
 *   cleanup report, and the document's spoken word count and listening estimate, too).
 * Does NOT belong: Playback (the player refetches audio itself) or presentation.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { operationCallback } from '@/lib/operationSounds';
import { cleanupKey, refreshSpokenCounts } from './cleanupQueries';
import { ApiError, api } from './client';
import { keys } from './queries';
import type {
  CastLineUpdate,
  CastPreset,
  CastReviewPage,
  Character,
  CharacterAssignment,
  DialogueTagEdit,
  DialogueTags,
  DocumentStyles,
  SectionCharacter,
  SentenceStyleChange,
  SentenceTake,
} from './types';

export const stylesKey = (documentId: string) => ['documents', documentId, 'styles'] as const;
const charactersKey = (documentId: string) => ['documents', documentId, 'characters'] as const;
const sectionCharactersKey = (documentId: string) =>
  [...charactersKey(documentId), 'sections'] as const;
const presetsKey = ['cast-presets'] as const;
const reviewKey = (documentId: string) => ['documents', documentId, 'cast-review'] as const;
const dialogueKey = ['preferences', 'dialogue'] as const;

export function useDocumentStyles(documentId: string) {
  return useQuery({
    queryKey: stylesKey(documentId),
    queryFn: () => api<DocumentStyles>(`/api/documents/${documentId}/styles`),
  });
}

export function useStyleSentences(documentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: SentenceStyleChange) =>
      api<DocumentStyles>(`/api/documents/${documentId}/styles`, { method: 'PUT', json: change }),
    onSuccess: (styles, change) => {
      client.setQueryData(stylesKey(documentId), styles);
      if (!('skip' in change)) return;
      void client.invalidateQueries({ queryKey: cleanupKey(documentId) });
      void client.invalidateQueries({ queryKey: keys.ignoredText(documentId) });
      refreshSpokenCounts(client, documentId);
    },
  });
}

export function useCast(documentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (cast: { dialogueVoiceId?: string | null; splitDialogue?: boolean }) =>
      api<DocumentStyles>(`/api/documents/${documentId}/cast`, { method: 'PUT', json: cast }),
    onSuccess: (styles) => client.setQueryData(stylesKey(documentId), styles),
  });
}

export function useCharacters(documentId: string, enabled = true) {
  return useQuery({
    queryKey: charactersKey(documentId),
    queryFn: () => api<Character[]>(`/api/documents/${documentId}/characters`),
    enabled,
  });
}

export function useSectionCharacters(documentId: string, sectionIndex: number) {
  return useQuery({
    queryKey: [...sectionCharactersKey(documentId), sectionIndex],
    queryFn: ({ signal }) =>
      api<SectionCharacter[]>(`/api/documents/${documentId}/sections/${sectionIndex}/characters`, {
        signal,
      }),
    staleTime: 30_000,
  });
}

export function useAssignCharacter(documentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (assignment: CharacterAssignment) =>
      api<Character[]>(`/api/documents/${documentId}/characters`, {
        method: 'PUT',
        json: assignment,
      }),
    onSuccess: (characters) => {
      client.setQueryData(charactersKey(documentId), characters);
      return client.invalidateQueries({ queryKey: sectionCharactersKey(documentId) });
    },
  });
}

export function useUpdateCharacterAliases(documentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (update: { name: string; aliases: string[] }) =>
      api<Character[]>(`/api/documents/${documentId}/characters/aliases`, {
        method: 'PUT',
        json: update,
      }),
    onSuccess: async (characters) => {
      client.setQueryData(charactersKey(documentId), characters);
      await Promise.all([
        client.invalidateQueries({ queryKey: sectionCharactersKey(documentId) }),
        client.invalidateQueries({ queryKey: reviewKey(documentId) }),
        client.invalidateQueries({ queryKey: stylesKey(documentId) }),
      ]);
    },
  });
}

export function useCastPresets(enabled = true) {
  return useQuery({
    queryKey: presetsKey,
    queryFn: () => api<CastPreset[]>('/api/cast-presets'),
    enabled,
  });
}

export function useSavePreset(documentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api<CastPreset>(`/api/documents/${documentId}/cast-presets`, {
        method: 'POST',
        json: { name },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: presetsKey }),
  });
}

export function useApplyPreset(documentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (presetId: string) =>
      api<Character[]>(`/api/documents/${documentId}/cast-presets/${presetId}/apply`, {
        method: 'POST',
      }),
    onSuccess: (characters) => {
      client.setQueryData(charactersKey(documentId), characters);
      return client.invalidateQueries({ queryKey: sectionCharactersKey(documentId) });
    },
  });
}

export function useDeletePreset() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (presetId: string) =>
      api<void>(`/api/cast-presets/${presetId}`, { method: 'DELETE' }),
    onSuccess: operationCallback('deleted', () =>
      client.invalidateQueries({ queryKey: presetsKey }),
    ),
    onError: operationCallback('failed'),
  });
}

export function useCastReview(
  documentId: string,
  query: Readonly<{
    offset: number;
    unassigned: boolean;
    q: string;
    section?: number | undefined;
    index?: number | undefined;
  }>,
) {
  return useQuery({
    queryKey: [...reviewKey(documentId), query],
    queryFn: ({ signal }) =>
      api<CastReviewPage>(`/api/documents/${documentId}/cast/review`, { query, signal }),
  });
}

export function isStaleCastCorrection(error: unknown) {
  return error instanceof ApiError && ['speaker_changed', 'quote_changed'].includes(error.code);
}

export function useCorrectSpeaker(documentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      index,
      ...change
    }: CastLineUpdate & { index: number; expectedSpeaker?: string | null }) =>
      api<void>(`/api/documents/${documentId}/cast/review/${index}`, {
        method: 'PUT',
        json: change,
      }),
    onError: (error) => {
      if (isStaleCastCorrection(error)) {
        return client.invalidateQueries({ queryKey: reviewKey(documentId) });
      }
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: reviewKey(documentId) }),
        client.invalidateQueries({ queryKey: charactersKey(documentId) }),
        client.invalidateQueries({ queryKey: stylesKey(documentId) }),
      ]);
    },
  });
}

export function useDialogueTags() {
  return useQuery({
    queryKey: dialogueKey,
    queryFn: () => api<DialogueTags>('/api/preferences/dialogue'),
  });
}

export type DialogueTagChange = DialogueTagEdit | { action: 'clear' };

export function useSaveDialogueTags() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (edit: DialogueTagChange) =>
      api<DialogueTags>(
        '/api/preferences/dialogue',
        edit.action === 'clear'
          ? { method: 'PUT', json: { tags: [] } }
          : { method: 'PATCH', json: edit },
      ),
    onSuccess: (tags) => {
      client.setQueryData(dialogueKey, tags);
      void client.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: () => void client.invalidateQueries({ queryKey: dialogueKey }),
  });
}

export function useMakeTake(documentId: string, index: number) {
  return useMutation({
    mutationFn: (input: { voiceId: string; take?: number }) =>
      api<SentenceTake>(`/api/documents/${documentId}/segments/${index}/takes`, {
        method: 'POST',
        json: input,
      }),
  });
}
