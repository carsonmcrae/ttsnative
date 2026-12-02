// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The host-only local writing assistant's API queries.
 * Scope: Opt-in settings, installed local models and chat turns.
 * Does NOT belong: Direct access to Ollama from a browser.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { components } from '@/api/schema.gen';
import { onThisComputer } from '@/features/lan/LanIndicator';

type AssistantConfig = components['schemas']['LocalAssistantConfig'];
export type AssistantMessage = components['schemas']['LocalAssistantMessage'];
type AssistantChat = components['schemas']['LocalAssistantChat'];
type AssistantModels = components['schemas']['LocalAssistantModels'];
type AssistantReply = components['schemas']['LocalAssistantReply'];

const BASE = '/api/local-assistant';
const settingsKey = ['local-assistant', 'settings'] as const;

export function useAssistantSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: () => api<AssistantConfig>(BASE + '/settings'),
    enabled: onThisComputer(),
    staleTime: 60_000,
    retry: false,
  });
}

export function useUpdateAssistantSettings() {
  const query = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) =>
      api<AssistantConfig>(BASE + '/settings', { method: 'PUT', json: { enabled } }),
    onSuccess: (config) => query.setQueryData(settingsKey, config),
  });
}

export function useAssistantModels(active: boolean) {
  return useQuery({
    queryKey: ['local-assistant', 'models'],
    queryFn: () => api<AssistantModels>(BASE + '/models'),
    enabled: active,
    retry: false,
  });
}

export function useAskAssistant() {
  return useMutation({
    mutationFn: (request: AssistantChat) =>
      api<AssistantReply>(BASE + '/chat', { method: 'POST', json: request }),
  });
}
