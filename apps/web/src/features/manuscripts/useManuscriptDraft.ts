// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Edit one manuscript against its last saved revision.
 * Scope: Safe writes, explicit reload after a concurrent change, and actions against saved text.
 * Does NOT belong: Form layout, chapter ordering controls, or network transport.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, apiBlob, ApiError } from '@/api/client';
import { keys } from '@/api/queries';
import type { DocumentDetail } from '@/api/types';
import {
  downloadManuscript,
  draftAsText,
  draftOf,
  hasChanges,
  manuscriptKey,
  manuscriptKeys,
  type Manuscript,
  type ManuscriptFormat,
  type ManuscriptWrite,
} from './manuscriptData';

export function useManuscriptDraft(initial: Manuscript) {
  const [saved, setSaved] = useState(() => draftOf(initial));
  const [draft, setDraft] = useState(saved);
  const client = useQueryClient();
  const navigate = useNavigate();
  const path = '/api/manuscripts/' + initial.id;

  const accept = (item: Manuscript) => {
    const updated = draftOf(item);
    setDraft(updated);
    setSaved(updated);
    client.setQueryData(manuscriptKey(initial.id), item);
    void client.invalidateQueries({ queryKey: manuscriptKeys, exact: true });
  };
  const save = useMutation({
    mutationFn: (version: ManuscriptWrite) =>
      api<Manuscript>(path, { method: 'PUT', json: version }),
    onSuccess: accept,
  });
  const reload = useMutation({
    mutationFn: () => api<Manuscript>(path),
    onSuccess: (item) => {
      accept(item);
      save.reset();
    },
  });
  const copy = useMutation({
    mutationFn: (version: ManuscriptWrite) => navigator.clipboard.writeText(draftAsText(version)),
  });
  const exporting = useMutation({
    mutationFn: (format: ManuscriptFormat) => apiBlob(path + '/export', { query: { format } }),
    onSuccess: (blob, format) => downloadManuscript(blob, saved.title, format),
  });
  const read = useMutation({
    mutationFn: () => api<DocumentDetail>(path + '/read', { method: 'POST' }),
    onSuccess: (document) => {
      void client.invalidateQueries({ queryKey: keys.documents });
      void navigate('/read/' + document.id);
    },
  });

  return {
    draft,
    setDraft,
    dirty: hasChanges(saved, draft),
    conflict: save.error instanceof ApiError && save.error.code === 'manuscript_changed',
    busy: save.isPending || reload.isPending || exporting.isPending || read.isPending,
    save,
    reload,
    copy,
    exporting,
    read,
  };
}
