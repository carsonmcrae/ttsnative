// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Opt in to the writing assistant on the computer hosting TTSNative.
 * Scope: Connection instructions and a local-only preference.
 * Does NOT belong: Installing a model or sending manuscript text.
 */
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { Banner } from '@/components/ui/Feedback';
import { Switch } from '@/components/ui/Field';
import { Section } from '@/components/ui/Layout';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { useAssistantSettings, useUpdateAssistantSettings } from './queries';

export function AssistantSection() {
  const settings = useAssistantSettings();
  const update = useUpdateAssistantSettings();
  const error = update.error ?? settings.error;

  return (
    <Section
      title="Local writing assistant"
      description="Draft, revise or proofread with Ollama on this computer."
    >
      <div className="space-y-4">
        {onThisComputer() ? (
          <>
            <fieldset disabled={update.isPending || !settings.data}>
              <Switch
                label="Enable writing assistant"
                checked={settings.data?.enabled ?? false}
                onCheckedChange={(enabled) => update.mutate(enabled)}
              />
            </fieldset>
            <p className="text-sm text-muted">
              Start Ollama with cloud features disabled and at least one local model installed. The
              assistant uses only text you type or add as an excerpt.
            </p>
            <a
              href="https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-accent-text underline"
            >
              Ollama local-only setup
            </a>
          </>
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
