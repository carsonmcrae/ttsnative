// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Select a writing model connection from the optional assistant setup.
 * Scope: Runtime choices naturally ordered for a new or advanced user.
 * Does NOT belong: Downloading models, starting a runtime, or authorizing app actions.
 */
import { Button } from '@/components/ui/Button';
import type { AssistantProviderName } from './queries';

const providers = [
  { id: 'ollama', label: 'Ollama (recommended)', detail: 'Guided local model downloads.' },
  { id: 'llama-cpp', label: 'llama.cpp', detail: 'Connect to a local llama-server you manage.' },
  { id: 'custom', label: 'Custom endpoint', detail: 'Connect to a local or hosted model API.' },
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
      <legend className="pt-3 text-sm font-semibold">Writing model</legend>
      <p className="text-xs text-muted">
        Ollama and llama.cpp use local inference. A custom endpoint can run here or on another
        computer.
      </p>
      <div className="flex flex-wrap gap-2">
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
