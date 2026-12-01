// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Start and read one Voice Designer generation and save its candidates.
 * Scope: Host API requests and reuse of the generic job and voice caches.
 * Does NOT belong: Audition playback or the designer dialog.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import { keys } from './queries';
import type { components } from './schema.gen';
import type { JobOut, VoiceProfile } from './types';

export const DESIGNER_ENGINE_ID = 'qwen-designer';
export const DESIGNER_ENGINE_LABEL = 'Qwen Voice Designer';

const GENERATIONS = '/api/voice-designer/generations';

type Schemas = components['schemas'];
export type DesignCandidate = Schemas['DesignCandidate'];
type SaveVoice = Schemas['SaveCandidate'] & { jobId: string };

export function useStartVoiceDesign() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Schemas['DesignRequest']) =>
      api<JobOut>(GENERATIONS, { method: 'POST', json: input }),
    onSuccess: (job) => client.setQueryData(keys.job(job.id), job),
  });
}

export function useVoiceDesignCandidates(jobId: string | undefined) {
  return useQuery({
    queryKey: ['voice-designer', jobId],
    queryFn: () => api<Schemas['DesignResult']>(`${GENERATIONS}/${jobId}`),
    enabled: Boolean(jobId),
  });
}

export function useSaveDesignedVoice() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ jobId, ...input }: SaveVoice) =>
      api<VoiceProfile>(`${GENERATIONS}/${jobId}/save`, {
        method: 'POST',
        json: input,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.profiles });
      void client.invalidateQueries({ queryKey: keys.voices });
    },
  });
}
