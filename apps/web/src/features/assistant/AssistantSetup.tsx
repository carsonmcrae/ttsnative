// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Set up an optional local assistant from inside the app.
 * Scope: The setup introduction, runtime and model steps, and shared errors.
 * Does NOT belong: Installing the vendor's runtime directly or executing application actions.
 */
import { ShieldCheck } from 'lucide-react';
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
  const actions = useModelSetup();
  const error =
    actions.privacy.error ?? actions.download.error ?? actions.verify.error ?? actions.remove.error;

  return (
    <div className="grid gap-4 p-4">
      <div className="grid gap-2 rounded-xl border border-line bg-surface-2 p-4">
        <ShieldCheck size={22} className="text-accent-text" aria-hidden="true" />
        <h3 className="text-base font-semibold">Set up your local assistant</h3>
        <p className="text-sm text-muted">
          Get help writing chapters, finding books and making changes you approve. The model runs on
          this computer.
        </p>
      </div>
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
