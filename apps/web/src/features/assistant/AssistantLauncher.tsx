// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep one assistant entry point available on the computer hosting TTSNative.
 * Scope: Floating launcher, resizable panel, and transition between setup and conversation.
 * Does NOT belong: Sending manuscript text or managing a vendor runtime.
 */
import { BotMessageSquare } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { Button, IconButton } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { cn } from '@/lib/cn';
import { AssistantChatPanel } from './AssistantChatPanel';
import { AssistantCustomModelSetup } from './AssistantCustomModelSetup';
import { AssistantPanelFrame } from './AssistantPanelFrame';
import { AssistantProviderPicker } from './AssistantProviderPicker';
import { AssistantSetup } from './AssistantSetup';
import {
  type AssistantConfig,
  type AssistantMode,
  type AssistantProviderName,
  type AssistantSetupStatus,
  DEFAULT_ASSISTANT,
  useAssistantSettings,
  useAssistantSetup,
  useUpdateAssistantSettings,
} from './queries';

function AssistantStatus({
  checking,
  setupError,
  saveError,
  refresh,
}: Readonly<{
  checking: boolean;
  setupError: Error | null;
  saveError: Error | null;
  refresh: () => void;
}>) {
  if (checking) return <StatusRegion className="p-4">Checking the model connection…</StatusRegion>;
  return (
    <>
      {setupError ? (
        <div className="grid gap-2 p-4">
          <Banner tone="error" title={describeError(setupError)} />
          <Button size="sm" onClick={refresh}>
            Check again
          </Button>
        </div>
      ) : null}
      {saveError ? (
        <div className="px-4 pt-4">
          <Banner tone="error" title={describeError(saveError)} />
        </div>
      ) : null}
    </>
  );
}

function useAssistantSetupLink() {
  const location = useLocation();
  const navigate = useNavigate();
  const requested =
    location.pathname === '/settings' &&
    new URLSearchParams(location.search).get('assistant') === 'setup';
  function dismiss() {
    if (!requested) return;
    const search = new URLSearchParams(location.search);
    search.delete('assistant');
    void navigate(
      { pathname: location.pathname, search: search.toString(), hash: location.hash },
      { replace: true },
    );
  }
  return { requested, dismiss };
}

function selectedModel(models: readonly { model: string }[], preferred?: string | null) {
  return models.find((item) => item.model === preferred)?.model ?? models[0]?.model;
}

function canStartChat(enabled: boolean, model: string | undefined, setup?: AssistantSetupStatus) {
  return enabled && Boolean(model) && setup?.runtime.state === 'ready';
}

function useLauncherHere(showing: boolean, showLauncher: boolean) {
  return onThisComputer() && (showing || showLauncher);
}

function useLauncherFocus(showing: boolean) {
  const launcher = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef(false);

  useLayoutEffect(() => {
    if (showing || !restoreRef.current) return;
    restoreRef.current = false;
    launcher.current?.focus({ preventScroll: true });
  }, [showing]);

  return { launcher, restoreRef };
}

function useModelSurface(
  showing: boolean,
  setupOpen: boolean,
  mode: AssistantMode,
  configured: AssistantConfig,
  providerChoice: AssistantProviderName | null,
) {
  const active = setupOpen || mode === 'model';
  const configuredProvider = configured.selectedProvider;
  const provider = providerChoice ?? configuredProvider;
  const runtime = useAssistantSetup(
    showing && active,
    showing && active && (!configured.enabled || setupOpen),
    provider,
  );
  const model = selectedModel(runtime.data?.verified ?? [], configured.selectedModel);
  const ready =
    provider === configuredProvider &&
    canStartChat(Boolean(configured.enabled), model, runtime.data);
  return {
    active,
    provider,
    runtime,
    model,
    ready,
    optionalSetup: active && (setupOpen || !ready),
  };
}

export function AssistantLauncher() {
  const settings = useAssistantSettings();
  const save = useUpdateAssistantSettings();
  const configured = { ...DEFAULT_ASSISTANT, ...settings.data };
  const { requested, dismiss } = useAssistantSetupLink();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<AssistantMode>('commands');
  const [manage, setManage] = useState(false);
  const [providerChoice, setProviderChoice] = useState<AssistantProviderName | null>(null);
  const showing = open || requested;
  const { launcher, restoreRef } = useLauncherFocus(showing);
  const {
    active: modelSurface,
    provider,
    runtime,
    model,
    ready,
    optionalSetup,
  } = useModelSurface(showing, manage || requested, mode, configured, providerChoice);
  const refetch = runtime.refetch;
  const refresh = useCallback(() => void refetch(), [refetch]);

  if (!useLauncherHere(showing, Boolean(configured.showLauncher))) return null;

  function close() {
    restoreRef.current = true;
    setOpen(false);
    setManage(false);
    setMode('commands');
    setProviderChoice(null);
    dismiss();
  }

  function showCommands() {
    setOpen(true);
    setMode('commands');
    setManage(false);
    setProviderChoice(null);
    dismiss();
  }

  function startWriting(selectedModel: string, allowAppActions: boolean, customRevision?: string) {
    save.mutate(
      {
        enabled: true,
        selectedModel,
        selectedProvider: provider,
        allowAppActions,
        ...(customRevision ? { customRevision } : {}),
      },
      {
        onSuccess: () => {
          setOpen(true);
          setMode('model');
          setManage(false);
          setProviderChoice(null);
          dismiss();
        },
      },
    );
  }

  return (
    <>
      <IconButton
        ref={launcher}
        label="TTSNative Assistant"
        icon={<BotMessageSquare size={22} aria-hidden="true" />}
        size="md"
        className={cn(
          'absolute right-3 bottom-3 z-20 size-11 rounded-full border border-line bg-surface shadow-soft',
          (showing || !configured.showLauncher) && 'invisible',
        )}
        aria-expanded={showing}
        aria-controls="ttsnative-assistant"
        onClick={() => setOpen(true)}
      />
      <AssistantPanelFrame showing={showing} close={close}>
        {optionalSetup ? (
          <div className="grid gap-2 px-4 pt-4">
            <Button size="sm" variant="ghost" className="justify-self-start" onClick={showCommands}>
              Back to app commands
            </Button>
            <AssistantProviderPicker provider={provider} onChange={setProviderChoice} />
          </div>
        ) : null}
        {modelSurface ? (
          <AssistantStatus
            checking={runtime.isPending && showing && provider !== 'custom'}
            setupError={runtime.error}
            saveError={save.error}
            refresh={refresh}
          />
        ) : null}
        {optionalSetup && provider === 'custom' ? (
          <AssistantCustomModelSetup
            busy={save.isPending}
            onReady={(selectedModel, revision) => startWriting(selectedModel, false, revision)}
          />
        ) : null}
        {runtime.data && optionalSetup && provider !== 'custom' ? (
          <AssistantSetup
            setup={runtime.data}
            refresh={refresh}
            busy={save.isPending}
            onReady={startWriting}
          />
        ) : null}
        <AssistantChatPanel
          visible={showing && !optionalSetup}
          config={configured}
          settingsPending={settings.isPending}
          model={
            mode === 'model' && ready && runtime.data && model
              ? {
                  setup: runtime.data,
                  name: model,
                  change: (selectedModel) => save.mutate({ selectedModel }),
                  manage: () => setManage(true),
                }
              : undefined
          }
          onChooseModel={() => setMode('model')}
          onCommands={showCommands}
        />
      </AssistantPanelFrame>
    </>
  );
}
