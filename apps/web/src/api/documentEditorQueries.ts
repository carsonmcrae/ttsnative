// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Fetch revision history and private comments and refresh reader data after changes.
 * Scope: Document-scoped caches containing text, segment indexes, and derived analysis.
 * Does NOT belong: Reader controls or remapping active playback.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { announceOperation } from '@/lib/operationSounds';
import { ApiError, api } from './client';
import { keys } from './queries';
import type {
  CommentIn,
  CommentOut,
  CommentText,
  EditorState,
  EditRequest,
  RestoreRequest,
} from './types';

export type EditAction =
  { mode: 'edit'; body: EditRequest } | { mode: 'restore'; body: RestoreRequest };
type CommentAction =
  | { mode: 'add'; body: CommentIn }
  | { mode: 'edit'; id: string; body: CommentText }
  | { mode: 'delete'; id: string };

const editorKey = (id: string) => [...keys.document(id), 'editor'] as const;
const commentKey = (id: string) => [...keys.document(id), 'comments'] as const;
const globalSearch = ['global-search'] as const;

export function isRevisionConflict(error: unknown) {
  return error instanceof ApiError && ['stale_revision', 'stale_paragraph'].includes(error.code);
}

export function isIndentationOnly(action: EditAction, editor?: EditorState) {
  if (action.mode === 'edit') {
    return action.body.indentation !== undefined && action.body.text === action.body.expectedText;
  }
  const entry = editor?.history.find((edit) => edit.version === action.body.editId);
  return Boolean(entry?.indentationChanged && entry.before === entry.after);
}

export function useDocumentEditor(id: string, enabled: boolean) {
  return useQuery({
    queryKey: editorKey(id),
    queryFn: () => api<EditorState>('/api/documents/' + id + '/editor'),
    enabled,
  });
}

export function useDocumentEdit(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ mode, body }: EditAction) =>
      api<EditorState>('/api/documents/' + id + '/edits' + (mode === 'restore' ? '/restore' : ''), {
        method: 'POST',
        json: body,
      }),
    onSuccess: async (state, action) => {
      const { body, mode } = action;
      client.setQueryData(editorKey(id), state);
      const firstAffected =
        mode === 'edit'
          ? body.sectionIndex
          : (body.sectionIndex ??
            state.history.find((edit) => edit.version === body.editId)?.sectionIndex ??
            0);
      if (isIndentationOnly(action, state)) {
        // A section boundary can fall inside one paragraph, whose two fragments share a setting.
        await Promise.all([
          client.invalidateQueries({ queryKey: [...keys.document(id), 'sections'] }),
          client.invalidateQueries({ queryKey: keys.ignoredText(id) }),
        ]);
        return;
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: keys.documents, exact: true }),
        client.invalidateQueries({ queryKey: keys.document(id), exact: true }),
        client.invalidateQueries({ queryKey: keys.ignoredText(id) }),
        client.invalidateQueries({ queryKey: globalSearch }),
        client.invalidateQueries({
          queryKey: [...keys.document(id), 'sections'],
          predicate: ({ queryKey }) => Number(queryKey[3]) >= firstAffected,
        }),
        ...[
          'bookmarks',
          'search',
          'styles',
          'characters',
          'cast-review',
          'cleanup',
          'sound-effects',
          'comments',
          'reading-preset',
        ].map((name) => client.invalidateQueries({ queryKey: [...keys.document(id), name] })),
      ]);
    },
    onError: async (error) => {
      if (isRevisionConflict(error)) {
        await client.invalidateQueries({ queryKey: keys.document(id) });
      }
    },
  });
}

export function useDocumentComments(id: string, enabled: boolean) {
  return useQuery({
    queryKey: commentKey(id),
    queryFn: () => api<CommentOut[]>('/api/documents/' + id + '/comments'),
    enabled,
  });
}

export function useDocumentCommentChange(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (change: CommentAction) => {
      const path = '/api/documents/' + id + '/comments';
      if (change.mode === 'add')
        return api<CommentOut>(path, { method: 'POST', json: change.body });
      if (change.mode === 'edit') {
        return api<CommentOut>(path + '/' + change.id, { method: 'PATCH', json: change.body });
      }
      return api<void>(path + '/' + change.id, { method: 'DELETE' });
    },
    onSuccess: async (_result, change) => {
      if (change.mode === 'delete') announceOperation('deleted');
      await Promise.all([
        client.invalidateQueries({ queryKey: commentKey(id) }),
        client.invalidateQueries({ queryKey: globalSearch }),
      ]);
    },
    onError: (_error, change) => {
      if (change.mode === 'delete') announceOperation('failed');
    },
  });
}
