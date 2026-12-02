// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Host-only writing chat and explicit actions on its drafts.
 * Scope: Open/close, temporary conversation, optional excerpt, and explicit actions on a reply.
 * Does NOT belong: Silent changes to documents or executing instructions emitted by a model.
 */
import { BotMessageSquare, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { describeError } from '@/api/client';
import { usePasteText } from '@/api/queries';
import { Button, IconButton } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select, Textarea } from '@/components/ui/Field';
import { useChapterInsertion } from '@/features/manuscripts/ChapterInsertion';
import {
  type AssistantMessage,
  useAskAssistant,
  useAssistantModels,
  useAssistantSettings,
} from './queries';

function InsertReply({ reply }: Readonly<{ reply: string }>) {
  const target = useChapterInsertion();
  const hint = useId();
  const [result, setResult] = useState<{ chapterId: string; applied: boolean } | null>(null);
  if (!target) return null;
  const insertion = result?.chapterId === target.id ? result : null;
  return (
    <div className="flex flex-col gap-1.5">
      <Button
        size="sm"
        aria-describedby={hint}
        onClick={() => setResult({ chapterId: target.id, applied: target.append(reply) })}
      >
        Insert reply in chapter
      </Button>
      <p id={hint} className="text-xs break-words text-muted">
        Appends to {target.title}.
      </p>
      {insertion ? (
        <StatusRegion className="text-sm text-muted">
          {insertion.applied
            ? 'Reply inserted. Save the draft to keep it.'
            : 'This chapter is too long to fit the reply. Shorten the chapter or choose another.'}
        </StatusRegion>
      ) : null}
    </div>
  );
}

function AssistantPanel({ open, onClose }: Readonly<{ open: boolean; onClose: () => void }>) {
  const models = useAssistantModels(open);
  const ask = useAskAssistant();
  const save = usePasteText();
  const [model, setModel] = useState('');
  const [turns, setTurns] = useState<AssistantMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const selectedModel = models.data?.models.includes(model) ? model : models.data?.models[0];
  const lastReply = turns.findLast((turn) => turn.role === 'assistant');
  const error = ask.error ?? save.error;

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  function send() {
    if (!selectedModel || !draft.trim() || ask.isPending) return;
    const question: AssistantMessage = { role: 'user', content: draft.trim() };
    const context = excerpt.trim();
    const messages = [question];
    let remaining = 24_000 - question.content.length - context.length;
    for (const turn of turns.slice(-10).reverse()) {
      if (turn.content.length > remaining) break;
      messages.unshift(turn);
      remaining -= turn.content.length;
    }
    ask.mutate(
      { model: selectedModel, messages, selectedText: context },
      {
        onSuccess: ({ content }) => {
          setTurns((previous) => [...previous, question, { role: 'assistant', content }]);
          setDraft('');
        },
      },
    );
  }

  function clear() {
    setTurns([]);
    setDraft('');
    setExcerpt('');
    ask.reset();
    save.reset();
  }

  return (
    <aside
      aria-label="Writing assistant"
      hidden={!open}
      className="pointer-events-auto absolute inset-x-3 bottom-3 z-30 max-h-[calc(100%_-_1.5rem)] flex-col overflow-y-auto rounded-xl border border-line bg-surface shadow-soft sm:left-auto sm:w-[26rem]"
    >
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <BotMessageSquare size={17} aria-hidden="true" />
        <h2 className="mr-auto text-sm font-semibold">Writing assistant</h2>
        <Link to="/settings#local-assistant" className="text-xs text-accent-text">
          Settings
        </Link>
        <IconButton
          label="Close writing assistant"
          icon={<X size={17} />}
          size="sm"
          onClick={onClose}
        />
      </header>
      <div className="grid gap-3 p-3">
        {models.isPending ? (
          <p role="status" className="text-sm text-muted">
            Checking local models…
          </p>
        ) : null}
        {models.error ? (
          <div className="grid gap-2">
            <Banner tone="error" title={describeError(models.error)} />
            <Button size="sm" onClick={() => void models.refetch()}>
              Try again
            </Button>
          </div>
        ) : null}
        {models.data && !selectedModel ? (
          <p className="text-sm text-muted">
            Install a local model in Ollama, then reload the model list.
          </p>
        ) : null}
        {selectedModel ? (
          <Field label="Local model">
            {({ id }) => (
              <Select
                id={id}
                value={selectedModel}
                onChange={(event) => setModel(event.target.value)}
              >
                {models.data?.models.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}
        <div role="log" aria-label="Conversation" className="grid max-h-60 gap-2 overflow-y-auto">
          {turns.map((turn, index) => (
            <div key={index} className="rounded-lg bg-surface-2 p-2 text-sm">
              <span className="font-medium">{turn.role === 'user' ? 'You' : 'Assistant'}</span>
              <p className="mt-1 break-words whitespace-pre-wrap">{turn.content}</p>
            </div>
          ))}
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
          className="grid gap-2"
        >
          <Field label="Ask the assistant">
            {({ id }) => (
              <Textarea
                id={id}
                ref={input}
                rows={2}
                maxLength={8000}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                className="min-h-16"
                placeholder="Help me revise the opening paragraph…"
              />
            )}
          </Field>
          <details>
            <summary className="cursor-pointer text-sm text-accent-text">
              Add a manuscript excerpt
            </summary>
            <Field label="Manuscript excerpt" className="mt-2">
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
          </details>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              type="submit"
              loading={ask.isPending}
              disabled={!selectedModel || !draft.trim()}
            >
              Send
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={ask.isPending || save.isPending}
              onClick={clear}
            >
              Clear chat
            </Button>
          </div>
        </form>
        {error ? <Banner tone="error" title={describeError(error)} /> : null}
        {lastReply ? (
          <>
            <Button
              size="sm"
              loading={save.isPending}
              onClick={() =>
                save.mutate({ title: 'Writing assistant draft', text: lastReply.content })
              }
            >
              Save reply to Library
            </Button>
            <InsertReply key={turns.length} reply={lastReply.content} />
          </>
        ) : null}
        {save.data ? (
          <Link
            to={'/read/' + save.data.id}
            onClick={onClose}
            className="text-sm text-accent-text underline"
          >
            Open saved draft
          </Link>
        ) : null}
      </div>
    </aside>
  );
}

export function AssistantLauncher() {
  const settings = useAssistantSettings();
  const [open, setOpen] = useState(false);
  if (!settings.data?.enabled) return null;
  return (
    <>
      {open ? null : (
        <Button
          variant="secondary"
          size="sm"
          className="absolute right-3 bottom-3 z-20"
          icon={<BotMessageSquare size={16} aria-hidden="true" />}
          onClick={() => setOpen(true)}
        >
          Writing assistant
        </Button>
      )}
      <AssistantPanel open={open} onClose={() => setOpen(false)} />
    </>
  );
}
