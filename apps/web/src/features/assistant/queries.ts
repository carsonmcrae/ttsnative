// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Browser access to the host's optional assistant.
 * Scope: Setup queries, user preferences, typed chat results and local NDJSON transport.
 * Does NOT belong: Direct transport to any inference runtime.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, apiResponse } from '@/api/client';
import type { components } from '@/api/schema.gen';
import type { JobOut } from '@/api/types';
import { onThisComputer } from '@/features/lan/LanIndicator';

export type AssistantProviderName = AssistantConfig['selectedProvider'];
export type AssistantMode = 'commands' | 'model';
export type AssistantConfig = components['schemas']['LocalAssistantConfig'];
export type AssistantMessage = components['schemas']['LocalAssistantMessage'];
export type AssistantSetupStatus = components['schemas']['AssistantSetupStatus'];
export type AssistantModelCheck = components['schemas']['LocalAssistantCheck'];
type CustomAssistantSettings = components['schemas']['CustomAssistantSettings'];
type CustomAssistantUpdate = components['schemas']['CustomAssistantUpdate'];
type ReplySchema = components['schemas']['AssistantToolReply'];
export type AssistantReply = Required<ReplySchema>;
export type AssistantTurn = components['schemas']['LocalAssistantTurn'];
export type AssistantSaved = components['schemas']['SavedAssistantChat'];
export type AssistantDecision = components['schemas']['AssistantDecision'];
type AssistantCommand = Omit<components['schemas']['AssistantBuiltinCommand'], 'selectedText'>;
export type AssistantSlashCommand = components['schemas']['AssistantCommandEntry'];
export const MODEL_MESSAGE_LIMIT = 8000;

const BASE = '/api/local-assistant';
const LOCAL = ['local-assistant'] as const;
const settingsKey = [...LOCAL, 'settings'] as const;
const setupKey = [...LOCAL, 'setup'] as const;
const conversationKey = [...LOCAL, 'conversation'] as const;
const customKey = [...LOCAL, 'custom-connection'] as const;
const CUSTOM = BASE + '/setup/custom';

export const DEFAULT_ASSISTANT: AssistantConfig = {
  enabled: false,
  showLauncher: true,
  rememberChat: false,
  allowAppActions: false,
  selectedModel: null,
  selectedProvider: 'ollama',
};

export function useAssistantSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: () => api<AssistantConfig>(BASE + '/settings'),
    enabled: onThisComputer(),
    staleTime: 60_000,
    retry: false,
  });
}

export function useAssistantCommandCatalog(active: boolean) {
  return useQuery({
    queryKey: [...LOCAL, 'command-catalog'],
    queryFn: ({ signal }) =>
      api<components['schemas']['AssistantCommandCatalog']>(BASE + '/commands/catalog', { signal }),
    enabled: active && onThisComputer(),
    retry: false,
    staleTime: Infinity,
  });
}

export function useUpdateAssistantSettings() {
  const query = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<AssistantConfig> & { customRevision?: string }) =>
      api<AssistantConfig>(BASE + '/settings', {
        method: 'PUT',
        json: {
          ...DEFAULT_ASSISTANT,
          ...query.getQueryData<AssistantConfig>(settingsKey),
          ...patch,
        },
      }),
    onSuccess: (config) => query.setQueryData(settingsKey, config),
  });
}

export function useAssistantSetup(
  active: boolean,
  polling: boolean,
  provider: AssistantProviderName = 'ollama',
) {
  return useQuery({
    queryKey: [...setupKey, provider],
    queryFn: () =>
      api<AssistantSetupStatus>(BASE + '/setup', {
        query: provider === 'ollama' ? {} : { provider },
      }),
    enabled: active && onThisComputer(),
    retry: false,
    refetchInterval: polling ? 3500 : false,
  });
}

export function useModelSetup(provider: AssistantProviderName = 'ollama') {
  const query = useQueryClient();
  const refresh = () => void query.invalidateQueries({ queryKey: setupKey });
  return {
    privacy: useMutation({
      mutationFn: () =>
        api<void>(BASE + '/setup/privacy', { method: 'POST', json: { confirm: true } }),
      onSuccess: refresh,
    }),
    download: useMutation({
      mutationFn: (model: string) =>
        api<JobOut>(BASE + '/setup/download', { method: 'POST', json: { model, confirm: true } }),
      onSuccess: refresh,
    }),
    verify: useMutation({
      mutationFn: (model: string) => verifyAssistantModel(model, provider),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (model: string) =>
        api<void>(BASE + '/setup/model', { method: 'DELETE', json: { model, confirm: true } }),
      onSuccess: refresh,
    }),
  };
}

function verifyAssistantModel(
  model: string,
  provider: AssistantProviderName,
  customRevision?: string | null,
) {
  return api<AssistantModelCheck>(BASE + '/setup/verify', {
    method: 'POST',
    json: {
      model,
      confirm: true,
      ...(provider === 'ollama' ? {} : { provider }),
      ...(customRevision ? { customRevision } : {}),
    },
  });
}

export function useCustomConnection(active: boolean) {
  return useQuery({
    queryKey: customKey,
    queryFn: ({ signal }) => api<CustomAssistantSettings>(CUSTOM, { signal }),
    enabled: active && onThisComputer(),
    retry: false,
  });
}

export function useCustomModelConnection() {
  const query = useQueryClient();
  const connection = useCustomConnection(true);
  const refresh = () => {
    void query.invalidateQueries({ queryKey: settingsKey });
    void query.invalidateQueries({ queryKey: setupKey });
  };

  async function save(input: CustomAssistantUpdate) {
    // Keep the optional API key out of the React Query mutation cache.
    const saved = await api<CustomAssistantSettings>(CUSTOM, { method: 'PUT', json: input });
    query.setQueryData(customKey, saved);
    refresh();
    return saved;
  }

  async function test(input: CustomAssistantUpdate) {
    const saved = await save(input);
    try {
      // Verify the submitted model using the same whitespace normalization as the save endpoint.
      return await verifyAssistantModel(input.model.trim(), 'custom', saved.revision);
    } finally {
      void query.invalidateQueries({ queryKey: setupKey });
    }
  }

  async function disconnect() {
    await api<void>(CUSTOM, { method: 'DELETE' });
    query.setQueryData(customKey, { baseUrl: null, model: null, hasKey: false, revision: null });
    refresh();
  }

  return { connection, save, test, disconnect };
}

export function useAssistantConversation(active: boolean) {
  return useQuery({
    queryKey: conversationKey,
    queryFn: () => api<AssistantSaved>(BASE + '/conversation'),
    enabled: active,
    retry: false,
  });
}

export function useSaveAssistantConversation() {
  const query = useQueryClient();
  return useMutation({
    scope: { id: 'assistant-conversation-save' },
    mutationFn: (draft: AssistantSaved) =>
      api<AssistantSaved>(BASE + '/conversation', { method: 'PUT', json: draft }),
    onSuccess: (value) => query.setQueryData(conversationKey, value),
  });
}

function normalizeReply(reply: ReplySchema): AssistantReply {
  return { actions: [], proposals: [], results: [], ...reply };
}

export async function sendAssistantCommand(
  body: AssistantCommand,
  signal: AbortSignal,
): Promise<AssistantReply> {
  return normalizeReply(await api(BASE + '/commands', { method: 'POST', json: body, signal }));
}

export async function decideAssistantTool(
  mode: AssistantMode,
  decision: AssistantDecision,
): Promise<AssistantReply> {
  const path = mode === 'commands' ? '/commands/decision' : '/tools/decision';
  return normalizeReply(await api(BASE + path, { method: 'POST', json: decision }));
}

type ChatEvent =
  | { type: 'token'; text: string }
  | { type: 'working' }
  | { type: 'heartbeat' }
  | { type: 'result'; reply: ReplySchema }
  | { type: 'error'; code: string; message: string };

function appendChatChunk(pending: string, chunk: string) {
  const combined = pending + chunk;
  if (combined.length > 512_000) throw new Error('The local assistant sent too much information.');
  return combined;
}

function consumeChatLines(
  lines: string[],
  update: (event: Extract<ChatEvent, { type: 'token' | 'working' }>) => void,
) {
  for (const line of lines) {
    const event = JSON.parse(line) as ChatEvent;
    if (event.type === 'result') return normalizeReply(event.reply);
    if (event.type === 'error') throw new ApiError(400, event);
    if (event.type === 'heartbeat') continue;
    update(event);
  }
  return undefined;
}

export async function streamAssistant(
  body: AssistantTurn,
  signal: AbortSignal,
  update: (event: Extract<ChatEvent, { type: 'token' | 'working' }>) => void,
): Promise<AssistantReply> {
  const response = await apiResponse(BASE + '/chat/stream', { method: 'POST', json: body, signal });
  if (!response.body) throw new Error('The local assistant did not return a response.');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending = appendChatChunk(pending, value);
      const boundary = pending.lastIndexOf('\n');
      if (boundary === -1) continue;
      const lines = pending.slice(0, boundary).split('\n');
      pending = pending.slice(boundary + 1);
      const result = consumeChatLines(lines, update);
      if (result) return result;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  throw new Error('The local assistant stopped before it could reply.');
}
