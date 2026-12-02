// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Select a local writing runtime from the optional assistant setup.
 * Scope: Runtime choices naturally ordered for a new or advanced user.
 * Does NOT belong: Downloading models, starting a runtime, or authorizing app actions.
 */
import { Button } from '@/components/ui/Button';
import type { AssistantProviderName } from './queries';

const providers = [
  { id: 'ollama', label: 'Ollama', detail: 'Guided model downloads and verification.' },
  { id: 'llama-cpp', label: 'llama.cpp', detail: 'Connect to a local llama-server you manage.' },
] satisfies Array<{ id: AssistantProviderName; label: string; detail: string }>;

export function AssistantProviderPicker({
  provider,
  onChange,
}: Readonly<{
  provider: AssistantProviderName;
  onChange: (provider: AssistantProviderName) => void;
}>) {
  return (
    <fieldset className="grid gap-2 border-b border-line px-4 py-3">
      <legend className="pt-3 text-sm font-semibold">Local writing model</legend>
      <p className="text-sm text-muted">
        Choose a runtime for drafting, rewriting and brainstorming.
      </p>
      <div className="grid grid-cols-2 gap-2">
        {providers.map((choice) => (
          <Button
            key={choice.id}
            aria-pressed={provider === choice.id}
            title={choice.detail}
            variant={provider === choice.id ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => onChange(choice.id)}
          >
            {choice.label}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
