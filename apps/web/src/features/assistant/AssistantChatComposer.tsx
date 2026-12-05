// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Compose a local assistant request and choose the manuscript context to share.
 * Scope: Message and excerpt fields, screen opt-in, and generation controls.
 * Does NOT belong: Making model requests or changing app state.
 */
import { Button } from '@/components/ui/Button';
import { Field, Switch, Textarea } from '@/components/ui/Field';
import {
  AssistantSlashMenu,
  commandTextLimit,
  SLASH_TEXT_LIMIT,
  useAssistantSlashCommands,
} from './AssistantSlashCommands';
import { type AssistantMode, MODEL_MESSAGE_LIMIT } from './queries';

function AssistantPromptField({
  commands,
  draft,
  limit,
  menu,
}: Readonly<{
  commands: boolean;
  draft: string;
  limit: number;
  menu: ReturnType<typeof useAssistantSlashCommands>;
}>) {
  return (
    <Field
      label="Ask the assistant"
      error={
        draft.length > limit ? `Use ${limit.toLocaleString()} characters or fewer.` : undefined
      }
      hint={
        menu.placeholder
          ? `Replace ${menu.placeholder} with your own details. ${menu.usage ?? ''}`
          : menu.usage
      }
    >
      {({ id, describedBy, invalid }) => (
        <Textarea
          id={id}
          ref={menu.input}
          rows={2}
          maxLength={commands ? SLASH_TEXT_LIMIT : limit}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          aria-autocomplete={commands ? 'list' : undefined}
          aria-haspopup={commands ? 'listbox' : undefined}
          aria-controls={menu.open && menu.active ? menu.listId : undefined}
          aria-activedescendant={menu.open && menu.active ? menu.optionId(menu.active) : undefined}
          value={draft}
          onChange={(event) => menu.change(event.target.value)}
          className="min-h-16"
          placeholder={
            commands
              ? 'Find a book, open a page, start a manuscript…'
              : 'Find a book, help with a chapter…'
          }
        />
      )}
    </Field>
  );
}

export function AssistantChatComposer({
  visible,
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
  sendDisabled,
  retry,
  saving,
  send,
  stop,
  clear,
}: Readonly<{
  visible: boolean;
  mode: AssistantMode;
  draft: string;
  setDraft: (value: string) => void;
  excerpt: string;
  setExcerpt: (value: string) => void;
  context: boolean;
  shareContext: (value: boolean) => void;
  screenLabel: string | null;
  pending: boolean;
  actionPending: boolean;
  sendDisabled: boolean;
  retry: boolean;
  saving: boolean;
  send: () => void;
  stop: () => void;
  clear: () => void;
}>) {
  const commands = mode === 'commands';
  const limit = commands ? commandTextLimit(draft) : MODEL_MESSAGE_LIMIT;
  const invalid = draft.length > limit;
  const menu = useAssistantSlashCommands(
    visible && commands && !pending && !actionPending,
    draft,
    setDraft,
  );
  const selecting = menu.open || Boolean(menu.placeholder);
  return (
    <form
      className="grid gap-2"
      onKeyDownCapture={menu.keyDown}
      onSubmit={(event) => {
        event.preventDefault();
        if (!selecting) send();
      }}
    >
      <AssistantPromptField commands={commands} draft={draft} limit={limit} menu={menu} />
      {menu.open ? <AssistantSlashMenu menu={menu} /> : null}
      {commands && !draft.trim() && !pending ? (
        <Button
          size="sm"
          variant="ghost"
          className="justify-self-start text-xs text-muted"
          aria-label="Browse slash commands"
          disabled={actionPending}
          onClick={menu.browse}
        >
          Type <kbd className="rounded border border-line px-1.5 font-mono text-xs">/</kbd> to
          browse commands
        </Button>
      ) : null}
      <SharedContext
        commands={commands}
        context={context}
        shareContext={shareContext}
        screenLabel={screenLabel}
        excerpt={excerpt}
        setExcerpt={setExcerpt}
      />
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
            disabled={!draft.trim() || actionPending || sendDisabled || invalid || selecting}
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

function SharedContext({
  commands,
  context,
  shareContext,
  screenLabel,
  excerpt,
  setExcerpt,
}: Readonly<{
  commands: boolean;
  context: boolean;
  shareContext: (value: boolean) => void;
  screenLabel: string | null;
  excerpt: string;
  setExcerpt: (value: string) => void;
}>) {
  return (
    <details>
      <summary className="cursor-pointer text-sm text-accent-text">
        {screenLabel ? 'Share context' : externalExcerptLabel(excerpt)}
      </summary>
      <div className="grid gap-2 py-2">
        {screenLabel ? (
          <>
            <Switch
              label="Include current screen"
              checked={context}
              onCheckedChange={shareContext}
            />
            <p className="text-xs text-muted">
              {context ? screenLabel : 'Screen context is off.'}
              {commands ? null : ' Add only the text you want to share.'}
            </p>
          </>
        ) : null}
        {commands ? null : (
          <Field label="Manuscript excerpt">
            {({ id }) => (
              <Textarea
                id={id}
                rows={2}
                maxLength={MODEL_MESSAGE_LIMIT}
                value={excerpt}
                onChange={(event) => setExcerpt(event.target.value)}
                className="min-h-16"
              />
            )}
          </Field>
        )}
      </div>
    </details>
  );
}

function externalExcerptLabel(excerpt: string) {
  return excerpt.trim() ? 'Manuscript excerpt included' : 'Add manuscript excerpt';
}
