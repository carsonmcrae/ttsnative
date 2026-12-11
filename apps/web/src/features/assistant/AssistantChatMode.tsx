// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Distinguish built-in app commands from optional writing model chat.
 * Scope: Command examples, mode switching, and model selection.
 * Does NOT belong: Running commands, granting permissions, or obtaining setup data.
 */
import { ArrowLeft, BookOpen, FilePenLine, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field, Select } from '@/components/ui/Field';
import type { AssistantSetupStatus } from './queries';

export interface WritingChatModel {
  setup: AssistantSetupStatus;
  name: string;
  change: (name: string) => void;
  manage: () => void;
}

export function AssistantChatMode({
  model,
  busy,
  onChooseModel,
  onCommands,
}: Readonly<{
  model?: WritingChatModel | undefined;
  busy: boolean;
  onChooseModel: () => void;
  onCommands: () => void;
}>) {
  if (!model) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="text-xs font-medium text-muted">App commands</span>
        <Button
          size="sm"
          variant="ghost"
          icon={<Sparkles size={14} />}
          disabled={busy}
          onClick={onChooseModel}
        >
          Use a writing model
        </Button>
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <Button
        size="sm"
        variant="ghost"
        icon={<ArrowLeft size={14} />}
        className="justify-self-start"
        disabled={busy}
        onClick={onCommands}
      >
        Use app commands
      </Button>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Writing model">
          {({ id }) => (
            <Select
              id={id}
              value={model.name}
              onChange={(event) => model.change(event.target.value)}
              disabled={busy}
            >
              {model.setup.verified.map((item) => (
                <option key={item.model}>{item.model}</option>
              ))}
            </Select>
          )}
        </Field>
        <Button size="sm" disabled={busy} onClick={model.manage}>
          Manage models
        </Button>
      </div>
    </div>
  );
}

export function CommandWelcome({ choose }: Readonly<{ choose: (prompt: string) => void }>) {
  return (
    <div className="grid gap-3 py-4">
      <div>
        <p className="font-semibold">What would you like to do?</p>
        <p className="mt-1 text-sm text-muted">Find a book, open a page, or start a manuscript.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          icon={<FilePenLine size={15} />}
          onClick={() => choose('Create a new book in the writing desk')}
        >
          Create a new book
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon={<BookOpen size={15} />}
          onClick={() => choose('Open the library')}
        >
          Open the Library
        </Button>
      </div>
    </div>
  );
}
