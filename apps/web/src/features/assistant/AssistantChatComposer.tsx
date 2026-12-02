// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Compose a local assistant request and choose the manuscript context to share.
 * Scope: Message and excerpt fields, screen opt-in, and generation controls.
 * Does NOT belong: Making model requests or changing app state.
 */
import { Button } from '@/components/ui/Button';
import { Field, Switch, Textarea } from '@/components/ui/Field';
import type { AssistantMode } from './queries';

export const COMMAND_LIMIT = 600;

export function AssistantChatComposer({
  mode,
  draft,
  setDraft,
  excerpt,
  setExcerpt,
  context,
  shareContext,
  screenLabel,
  pending,
  actionPending,
  retry,
  saving,
  send,
  stop,
  clear,
}: Readonly<{
  mode: AssistantMode;
  draft: string;
  setDraft: (value: string) => void;
  excerpt: string;
  setExcerpt: (value: string) => void;
  context: boolean;
  shareContext: (value: boolean) => void;
  screenLabel: string;
  pending: boolean;
  actionPending: boolean;
  retry: boolean;
  saving: boolean;
  send: () => void;
  stop: () => void;
  clear: () => void;
}>) {
  const commands = mode === 'commands';
  const limit = commands ? COMMAND_LIMIT : 8000;
  const invalid = draft.length > limit;
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <Field
        label="Ask the assistant"
        error={invalid ? `Use ${limit.toLocaleString()} characters or fewer.` : undefined}
      >
        {({ id, describedBy, invalid: invalidField }) => (
          <Textarea
            id={id}
            rows={2}
            maxLength={limit}
            aria-describedby={describedBy}
            aria-invalid={invalidField}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className="min-h-16"
            placeholder={
              commands
                ? 'Find a book, open a page, start a manuscript…'
                : 'Find a book, help with a chapter…'
            }
          />
        )}
      </Field>
      <details>
        <summary className="cursor-pointer text-sm text-accent-text">Share context</summary>
        <div className="grid gap-2 py-2">
          <Switch label="Include current screen" checked={context} onCheckedChange={shareContext} />
          <p className="text-xs text-muted">
            {context ? screenLabel : 'Screen context is off.'}
            {!commands ? ' Add only the text you want to share.' : null}
          </p>
          {!commands ? (
            <Field label="Manuscript excerpt">
              {({ id }) => (
                <Textarea
                  id={id}
                  rows={2}
                  maxLength={8000}
                  value={excerpt}
                  onChange={(event) => setExcerpt(event.target.value)}
                  className="min-h-16"
                />
              )}
            </Field>
          ) : null}
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        {pending ? (
          <Button size="sm" onClick={stop}>
            Stop reply
          </Button>
        ) : (
          <Button
            size="sm"
            type="submit"
            variant="primary"
            disabled={!draft.trim() || actionPending || invalid}
          >
            {retry ? 'Retry' : 'Send'}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={pending || actionPending || saving}
          onClick={clear}
        >
          Clear chat
        </Button>
      </div>
    </form>
  );
}
