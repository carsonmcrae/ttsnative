// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Manage the local assistant's opt-in and visibility.
 * Scope: Launcher preference, inference and optional owner-local conversation storage.
 * Does NOT belong: Installation, runtime transport or application tool execution.
 */
import { Link } from 'react-router';
import { describeError } from '@/api/client';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Banner } from '@/components/ui/Feedback';
import { Switch } from '@/components/ui/Field';
import { Section } from '@/components/ui/Layout';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { HOMEPAGE } from '@/lib/provenance';
import { DEFAULT_ASSISTANT, useAssistantSettings, useUpdateAssistantSettings } from './queries';

export function AssistantSection() {
  const settings = useAssistantSettings();
  const update = useUpdateAssistantSettings();
  const error = update.error ?? settings.error;
  const preferences = { ...DEFAULT_ASSISTANT, ...settings.data };

  return (
    <Section
      title="TTSNative Assistant"
      description="Use chat for app commands or connect a local or hosted model for writing help."
    >
      <div className="space-y-4">
        {onThisComputer() ? (
          <fieldset disabled={update.isPending || !settings.data} className="space-y-4">
            <Switch
              label="Show assistant button"
              checked={preferences.showLauncher}
              onCheckedChange={(showLauncher) => update.mutate({ showLauncher })}
            />
            {preferences.enabled ? (
              <>
                <Switch
                  label="Allow writing model"
                  checked={preferences.enabled}
                  onCheckedChange={(enabled) => update.mutate({ enabled })}
                />
                {preferences.selectedProvider !== 'custom' ? (
                  <Switch
                    label="Allow verified app actions"
                    checked={preferences.allowAppActions}
                    onCheckedChange={(allowAppActions) => update.mutate({ allowAppActions })}
                  />
                ) : null}
              </>
            ) : (
              <p className="text-sm text-muted">
                App commands are ready to use. Connect a model if you want writing help.
              </p>
            )}
            <Switch
              label="Save the current chat on this computer"
              checked={preferences.rememberChat}
              description="Saved chat is included in library backups. Turning this off clears the saved copy."
              onCheckedChange={(rememberChat) => update.mutate({ rememberChat })}
            />
            <Link
              to="/settings?assistant=setup#local-assistant"
              className={buttonClasses('secondary')}
            >
              Manage writing models
            </Link>
            <p className="text-sm text-muted">
              <a
                href={`${HOMEPAGE}/blob/main/docs/guides/agent-automation.md`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent-text underline"
              >
                Connect an external agent with MCP or CLI
              </a>
            </p>
          </fieldset>
        ) : (
          <p className="text-sm text-muted">
            Manage the assistant on the computer running TTSNative.
          </p>
        )}
        {error ? <Banner tone="error" title={describeError(error)} /> : null}
        {settings.error ? (
          <Button size="sm" loading={settings.isFetching} onClick={() => void settings.refetch()}>
            Reload assistant settings
          </Button>
        ) : null}
      </div>
    </Section>
  );
}
