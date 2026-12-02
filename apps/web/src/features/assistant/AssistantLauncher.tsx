// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep one assistant entry point available on the computer hosting TTSNative.
 * Scope: Floating launcher, resizable panel, and transition between setup and conversation.
 * Does NOT belong: Sending manuscript text or managing a vendor runtime.
 */
import { BotMessageSquare } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { Button, IconButton } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { cn } from '@/lib/cn';
import { AssistantChatPanel } from './AssistantChatPanel';
import { AssistantPanelFrame } from './AssistantPanelFrame';
import { AssistantSetup } from './AssistantSetup';
import {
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
  if (checking)
    return <StatusRegion className="p-4">Checking for a local model runtime…</StatusRegion>;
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

export function AssistantLauncher() {
  const settings = useAssistantSettings();
  const save = useUpdateAssistantSettings();
  const configured = { ...DEFAULT_ASSISTANT, ...settings.data };
  const { requested, dismiss } = useAssistantSetupLink();
  const [open, setOpen] = useState(false);
  const [manage, setManage] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const showing = open || requested;
  const setupOpen = manage || requested;
  const runtime = useAssistantSetup(showing, showing && (!configured.enabled || setupOpen));
  const refetch = runtime.refetch;
  const refresh = useCallback(() => void refetch(), [refetch]);
  const models = runtime.data?.verified ?? [];
  const model = selectedModel(models, configured.selectedModel);
  const ready = canStartChat(Boolean(configured.enabled), model, runtime.data);

  if (!useLauncherHere(showing, Boolean(configured.showLauncher))) return null;

  function close() {
    setOpen(false);
    dismiss();
    launcher.current?.focus();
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
        <AssistantStatus
          checking={runtime.isPending && showing}
          setupError={runtime.error}
          saveError={save.error}
          refresh={refresh}
        />
        {runtime.data && (!ready || setupOpen) ? (
          <AssistantSetup
            setup={runtime.data}
            refresh={refresh}
            busy={save.isPending}
            onReady={(selectedModel, allowAppActions) =>
              save.mutate(
                { enabled: true, selectedModel, allowAppActions },
                {
                  onSuccess: () => {
                    setOpen(true);
                    setManage(false);
                    dismiss();
                  },
                },
              )
            }
          />
        ) : null}
        {runtime.data && model ? (
          <AssistantChatPanel
            visible={showing && ready && !setupOpen}
            setup={runtime.data}
            config={configured}
            model={model}
            changeModel={(selectedModel) => save.mutate({ selectedModel })}
            manage={() => setManage(true)}
          />
        ) : null}
      </AssistantPanelFrame>
    </>
  );
}
