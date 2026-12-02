// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep the draft, job, selection and save state of one open Voice Designer session.
 * Scope: Lifecycle and coordination of existing job polling with the candidate and save requests.
 * Does NOT belong: Dialog layout or audio playback.
 */
import { useState } from 'react';
import { isJobActive, useCancelJob, useJob } from '@/api/queries';
import {
  useSaveDesignedVoice,
  useStartVoiceDesign,
  useVoiceDesignCandidates,
} from '@/api/voiceDesignerQueries';
import { canGenerateVoice, DEFAULT_DESIGN } from './VoiceDesignInputs';

export function useVoiceDesign() {
  const [draft, setDraft] = useState(DEFAULT_DESIGN);
  const [selected, setSelected] = useState<string | null>(null);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [name, setName] = useState('');
  const start = useStartVoiceDesign();
  const save = useSaveDesignedVoice();
  const cancel = useCancelJob();
  const status = useJob(start.data?.id);
  const job = status.data ?? start.data;
  const active = isJobActive(job);
  const completedId = job?.status === 'succeeded' ? job.id : undefined;
  const generation = useVoiceDesignCandidates(completedId);
  const candidates = generation.data?.candidates ?? [];
  const savedName = selected ? saved[selected] : undefined;
  const busy = start.isPending || save.isPending || cancel.isPending;
  const canSave = Boolean(selected && name.trim() && !savedName);
  const canGenerate = canGenerateVoice(draft) && !active && !busy;

  const edit = () => {
    start.reset();
    save.reset();
    cancel.reset();
    setSelected(null);
    setName('');
    setSaved({});
  };
  const select = (id: string) => {
    setSelected(id);
    setName('');
    save.reset();
  };
  const generate = () => {
    if (!canGenerate) return;
    cancel.reset();
    start.mutate({
      description: draft.description.trim(),
      text: draft.text.trim(),
      count: draft.count,
    });
  };
  const saveSelected = () => {
    if (!completedId || !selected || !canSave || busy) return;
    save.mutate(
      { jobId: completedId, candidateId: selected, name: name.trim() },
      { onSuccess: (profile) => setSaved((items) => ({ ...items, [selected]: profile.name })) },
    );
  };
  const stopAndClose = (close: () => void) => {
    if (active && job) cancel.mutate(job.id, { onSuccess: close });
    else close();
  };

  return {
    draft,
    setDraft,
    selected,
    select,
    saved,
    name,
    setName,
    savedName,
    candidates,
    job,
    active,
    busy,
    canSave,
    canGenerate,
    start,
    save,
    cancel,
    status,
    completedId,
    generation,
    edit,
    generate,
    saveSelected,
    stopAndClose,
  };
}
