// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Guide the owner through local runtime preparation.
 * Scope: Official installer link, privacy and network status, and consent.
 * Does NOT belong: Model installation or changing the runtime without confirmation.
 */
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Button, buttonClasses } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog } from '@/components/ui/Dialog';
import { Banner } from '@/components/ui/Feedback';
import type { AssistantProviderName, AssistantSetupStatus, useModelSetup } from './queries';

type RuntimeState = Exclude<AssistantSetupStatus['runtime']['state'], 'ready'>;

function OllamaInstaller({
  state,
  installerUrl,
}: Readonly<{
  state: Extract<RuntimeState, 'missing' | 'not_running' | 'needs_update'>;
  installerUrl: string;
}>) {
  const stopped = state === 'not_running';
  return (
    <section aria-labelledby="assistant-runtime-title" className="grid gap-2">
      <h4 id="assistant-runtime-title" className="font-semibold">
        Ollama runtime
      </h4>
      <p className="text-sm text-muted">
        {stopped
          ? 'Ollama is installed. Open it from the Start menu. Setup will continue when it is ready.'
          : 'Install or update Ollama using its official Windows installer. Return here after setup. TTSNative will detect it automatically.'}
      </p>
      {!stopped ? (
        <a
          className={buttonClasses('primary', 'sm') + ' gap-2 justify-self-start'}
          href={installerUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {state === 'needs_update' ? 'Update Ollama' : 'Install Ollama'}
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      ) : null}
    </section>
  );
}

function RuntimePrivacy({
  privacy,
}: Readonly<{ privacy: ReturnType<typeof useModelSetup>['privacy'] }>) {
  const [confirm, setConfirm] = useState(false);

  return (
    <section className="grid gap-2" aria-label="Local-only inference">
      <Banner tone="info" title="Turn off Ollama cloud features">
        TTSNative checks this setting before sending any message. This change applies to your Ollama
        installation.
      </Banner>
      {privacy.isSuccess ? (
        <p className="text-sm text-muted">
          Quit Ollama from the system tray and reopen it from the Start menu.
        </p>
      ) : (
        <Button
          className="justify-self-start"
          size="sm"
          loading={privacy.isPending}
          onClick={() => setConfirm(true)}
        >
          Use Ollama locally only
        </Button>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={closeOnly(() => setConfirm(false))}
        title="Turn off Ollama cloud features?"
        description="This changes the local-only setting for Ollama on this computer."
        confirmLabel="Turn off cloud features"
        destructive={false}
        onConfirm={() => {
          setConfirm(false);
          privacy.mutate();
        }}
      />
    </section>
  );
}

export function AssistantRuntimeSetup({
  provider,
  state,
  installerUrl,
  privacy,
  refresh,
}: Readonly<{
  provider: AssistantProviderName;
  state: RuntimeState;
  installerUrl: string;
  privacy: ReturnType<typeof useModelSetup>['privacy'];
  refresh: () => void;
}>) {
  const guidance = (() => {
    if (provider === 'llama-cpp') {
      return (
        <section aria-label="llama.cpp runtime" className="grid gap-2">
          <h4 className="font-semibold">llama.cpp runtime</h4>
          <p className="text-sm text-muted">
            Start an offline llama-server on this computer at 127.0.0.1:8080 with a local GGUF
            model. TTSNative checks the listener and model before sending any text.
          </p>
          <a
            className={buttonClasses('secondary', 'sm') + ' gap-2 justify-self-start'}
            href={installerUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            llama.cpp setup guide
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        </section>
      );
    }
    switch (state) {
      case 'network_exposed':
        return (
          <Banner tone="warning" title="Ollama’s local network setting couldn’t be verified">
            Make sure Ollama listens only on this computer, then restart it and check again.
          </Banner>
        );
      case 'cloud_enabled':
        return <RuntimePrivacy privacy={privacy} />;
      default:
        return <OllamaInstaller state={state} installerUrl={installerUrl} />;
    }
  })();

  return (
    <>
      {guidance}
      <Button size="sm" className="justify-self-start" onClick={refresh}>
        Check again
      </Button>
    </>
  );
}
