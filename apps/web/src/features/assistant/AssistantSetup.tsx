// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Set up an optional local assistant from inside the app.
 * Scope: The setup introduction, runtime and model steps, and shared errors.
 * Does NOT belong: Installing the vendor's runtime directly or executing application actions.
 */
import { describeError } from '@/api/client';
import { Banner } from '@/components/ui/Feedback';
import { AssistantModelSetup } from './AssistantModelSetup';
import { AssistantRuntimeSetup } from './AssistantRuntimeSetup';
import { type AssistantSetupStatus, useModelSetup } from './queries';

export function AssistantSetup({
  setup,
  refresh,
  busy,
  onReady,
}: Readonly<{
  setup: AssistantSetupStatus;
  refresh: () => void;
  busy: boolean;
  onReady: (model: string, allowAppActions: boolean) => void;
}>) {
  const provider = setup.runtime.provider === 'llama-cpp' ? 'llama-cpp' : 'ollama';
  const actions = useModelSetup(provider);
  const error =
    actions.privacy.error ?? actions.download.error ?? actions.verify.error ?? actions.remove.error;

  return (
    <div className="grid gap-4 p-4">
      {setup.runtime.state === 'ready' ? (
        <AssistantModelSetup
          setup={setup}
          actions={actions}
          refresh={refresh}
          busy={busy}
          onReady={onReady}
        />
      ) : (
        <AssistantRuntimeSetup
          provider={provider}
          state={setup.runtime.state}
          installerUrl={setup.installerUrl}
          privacy={actions.privacy}
          refresh={refresh}
        />
      )}
      {error ? <Banner tone="error" title={describeError(error)} /> : null}
    </div>
  );
}
