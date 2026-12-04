// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Edit one manuscript against its last saved revision.
 * Scope: Safe writes, explicit reload after a concurrent change, and actions against saved text.
 * Does NOT belong: Form layout, chapter ordering controls, or network transport.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type SetStateAction,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router';
import { api, apiBlob, ApiError } from '@/api/client';
import { keys } from '@/api/queries';
import type { DocumentDetail } from '@/api/types';
import { useUpdateInProgress } from '@/features/updates/UpdatesProvider';
import {
  clearRecovery,
  keepRecovery,
  newestRecovery,
  type RecoveredDraft,
  recoveryKey,
} from './draftRecovery';
import {
  downloadManuscript,
  draftAsText,
  draftOf,
  hasChanges,
  manuscriptKey,
  manuscriptKeys,
  manuscriptRevisions,
  validManuscript,
  type Manuscript,
  type ManuscriptExport,
  type ManuscriptWrite,
} from './manuscriptData';

const AUTOSAVE_DELAY_MS = 3000;

function saveDraft(path: string, version: ManuscriptWrite, protectPrevious: boolean) {
  return api<Manuscript>(path, {
    method: 'PUT',
    json: version,
    query: { protect_previous: protectPrevious || undefined },
  });
}

function resolveDraft(
  change: SetStateAction<ManuscriptWrite>,
  current: ManuscriptWrite,
  paused: boolean,
) {
  if (paused) return undefined;
  return typeof change === 'function' ? change(current) : change;
}

export function useManuscriptDraft(initial: Manuscript) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => draftOf(initial));
  const latestDraft = useRef(draft);
  const protectRevision = useRef<number | null>(null);
  const [buffer] = useState(() => recoveryKey(initial.id));
  const [recovery, setRecovery] = useState(() => newestRecovery(initial.id));
  const [recoveryActive, setRecoveryActive] = useState(false);
  const [bufferFailed, setBufferFailed] = useState(false);
  const [autosave, setAutosave] = useState(true);
  const consumedBuffer = useRef<string | undefined>(undefined);
  const client = useQueryClient();
  const navigate = useNavigate();
  const path = '/api/manuscripts/' + initial.id;
  const dirty = hasChanges(draftOf(saved), draft);
  const updating = useUpdateInProgress();

  const applyDraft = useCallback(
    (updated: ManuscriptWrite, baseline: ManuscriptWrite) => {
      latestDraft.current = updated;
      setDraft(updated);
      if (hasChanges(baseline, updated)) {
        setBufferFailed(
          !keepRecovery(buffer, updated, protectRevision.current === updated.revision),
        );
      } else {
        protectRevision.current = null;
        clearRecovery(buffer);
        setBufferFailed(false);
      }
    },
    [buffer],
  );

  const editDraft = useCallback(
    (change: SetStateAction<ManuscriptWrite>, protectPrevious = false) => {
      const updated = resolveDraft(change, latestDraft.current, updating);
      if (updated && protectPrevious) protectRevision.current = updated.revision;
      if (updated) applyDraft(updated, draftOf(saved));
    },
    [applyDraft, saved, updating],
  );

  const accept = (item: Manuscript, sent?: ManuscriptWrite) => {
    const baseline = draftOf(item);
    const latest = latestDraft.current;
    const updated =
      sent && hasChanges(sent, latest) ? { ...latest, revision: item.revision } : baseline;
    applyDraft(updated, baseline);
    setSaved(item);
    if (consumedBuffer.current) clearRecovery(consumedBuffer.current);
    consumedBuffer.current = undefined;
    setRecoveryActive(false);
    client.setQueryData<Manuscript>(manuscriptKey(initial.id), (previous) =>
      previous && previous.revision > item.revision ? previous : item,
    );
    void client.invalidateQueries({ queryKey: manuscriptKeys, exact: true });
    void client.invalidateQueries({ queryKey: manuscriptRevisions(initial.id) });
  };
  const save = useMutation({
    mutationFn: (version: ManuscriptWrite) =>
      saveDraft(path, version, protectRevision.current === version.revision),
    onSuccess: accept,
  });
  const reload = useMutation({
    mutationFn: () => api<Manuscript>(path),
    onSuccess: (item) => {
      accept(item);
      save.reset();
      restore.reset();
    },
  });
  const restore = useMutation({
    mutationFn: (revision: number) =>
      api<Manuscript>(path + `/revisions/${revision}/restore`, {
        method: 'POST',
        json: { expectedRevision: saved.revision },
      }),
    onSuccess: (item) => {
      accept(item);
      save.reset();
    },
  });
  const copy = useMutation({
    mutationFn: (version: ManuscriptWrite) => navigator.clipboard.writeText(draftAsText(version)),
  });
  const exporting = useMutation({
    mutationFn: (options: ManuscriptExport) => apiBlob(`${path}/export`, { query: options }),
    onSuccess: (blob, { format }) => downloadManuscript(blob, saved.title, format),
  });
  const read = useMutation({
    mutationFn: () => api<DocumentDetail>(path + '/read', { method: 'POST' }),
    onSuccess: (document) => {
      void client.invalidateQueries({ queryKey: keys.documents });
      void navigate('/read/' + document.id);
    },
  });
  const refreshed = initial.revision > saved.revision;
  const conflict =
    (refreshed && dirty) ||
    draft.revision !== saved.revision ||
    (save.error instanceof ApiError && save.error.code === 'manuscript_changed') ||
    (restore.error instanceof ApiError && restore.error.code === 'manuscript_changed');
  const editsPaused =
    updating || restore.isPending || reload.isPending || exporting.isPending || read.isPending;
  const busy = save.isPending || editsPaused;
  const { mutate: send, error: saveError } = save;
  const adoptFresh = useEffectEvent(() => {
    accept(initial);
    save.reset();
    restore.reset();
  });

  useEffect(() => {
    if (refreshed && !dirty && !busy) adoptFresh();
  }, [refreshed, initial, dirty, busy]);

  useEffect(() => {
    if (!autosave || !dirty || conflict || busy || saveError || !validManuscript(draft)) return;
    const timeout = globalThis.setTimeout(() => send(draft), AUTOSAVE_DELAY_MS);
    return () => globalThis.clearTimeout(timeout);
  }, [autosave, draft, busy, conflict, dirty, saveError, send]);

  function recover(copy: RecoveredDraft) {
    consumedBuffer.current = copy.key;
    setRecoveryActive(true);
    editDraft(copy.draft, copy.protectPrevious);
    setRecovery(null);
  }

  function discardRecovery(key: string) {
    clearRecovery(key);
    setRecovery(null);
  }

  return {
    draft,
    saved,
    setDraft: editDraft,
    dirty,
    conflict,
    busy,
    editsPaused,
    save,
    reload,
    copy,
    exporting,
    read,
    restore,
    autosave,
    setAutosave,
    recovery,
    recoveryActive,
    bufferFailed,
    recover,
    discardRecovery,
  };
}
