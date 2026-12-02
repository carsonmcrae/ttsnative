// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Conversational access to local models and verified application actions.
 * Scope: Bounded chat, explicit context sharing, streaming, confirmations and action results.
 * Does NOT belong: Vendor runtime setup or authority to execute raw model output.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { usePasteText } from '@/api/queries';
import type { components } from '@/api/schema.gen';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select, Switch } from '@/components/ui/Field';
import { applyAssistantBrowserAction } from '@/features/agent/assistantBrowserAction';
import { useChapterInsertion } from '@/features/manuscripts/ChapterInsertion';
import { AssistantChatComposer } from './AssistantChatComposer';
import { usePlayer } from '@/features/player/PlayerProvider';
import {
  type AssistantConfig,
  type AssistantMessage,
  type AssistantReply,
  type AssistantSaved,
  type AssistantSetupStatus,
  decideAssistantTool,
  streamAssistant,
  useAssistantConversation,
  useSaveAssistantConversation,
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

const EMPTY: AssistantMessage[] = [];

function useScreenContext(): components['schemas']['AssistantContext'] {
  const { pathname } = useLocation();
  const { controller, state } = usePlayer();
  const chapter = useChapterInsertion();
  if (pathname.startsWith('/read/')) {
    const documentId = pathname.slice(6);
    const position = state.document?.id === documentId ? state.segmentIndex : null;
    return {
      screen: 'reader',
      documentId,
      segmentIndex: position,
      sectionIndex: position == null ? null : (controller.sectionAt(position)?.index ?? null),
    };
  }
  if (pathname === '/write' || pathname.startsWith('/write/')) {
    const [manuscriptId, chapterId] = chapter?.id.split(':') ?? [pathname.slice(7) || null];
    return { screen: 'write', manuscriptId: manuscriptId ?? null, chapterId: chapterId ?? null };
  }
  if (pathname === '/library') return { screen: 'library' };
  if (pathname === '/voices') return { screen: 'voices' };
  if (pathname === '/settings') return { screen: 'settings' };
  return { screen: 'other' };
}

type Proposal = AssistantReply['proposals'][number];

function ToolResults({
  reply,
  conversationId,
  generating,
  busy,
  setBusy,
  onOutcome,
}: Readonly<{
  reply: AssistantReply;
  conversationId: string;
  generating: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onOutcome: (response: AssistantReply) => void;
}>) {
  const [pending, setPending] = useState<Proposal | null>(null);
  const [processed, setProcessed] = useState<string[]>([]);
  const [error, setError] = useState<unknown>(null);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const locked = generating || busy;

  async function decide(proposal: Proposal, approve: boolean) {
    setBusy(true);
    setError(null);
    try {
      const outcome = await decideAssistantTool({
        conversationId,
        ticket: proposal.ticket,
        approve,
      });
      setProcessed((previous) => [...previous, proposal.ticket]);
      setPending(null);
      onOutcome(outcome);
      if (approve) {
        void cache.invalidateQueries({
          predicate: ({ queryKey }) =>
            [
              'documents',
              'document',
              'manuscripts',
              'preferences',
              'voices',
              'cast-review',
              'characters',
            ].includes(String(queryKey[0])),
        });
        for (const action of outcome.actions) {
          if (!applyAssistantBrowserAction(action, navigate)) {
            setError(new Error('The approved navigation could not be opened.'));
          }
        }
      }
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2">
      {reply.results.map(({ tool, summary, status }, index) => (
        <p key={tool + index} className="rounded-lg bg-surface-2 px-3 py-2 text-sm">
          <span className="font-medium">
            {status === 'completed'
              ? 'Completed'
              : status === 'declined'
                ? 'Declined'
                : 'Needs attention'}
          </span>
          <span className="block text-muted">{summary}</span>
        </p>
      ))}
      {reply.proposals
        .filter(({ ticket }) => !processed.includes(ticket))
        .map((proposal) => (
          <div key={proposal.ticket} className="grid gap-2 rounded-lg border border-line p-3">
            <span className="font-medium">{proposal.title}</span>
            <p className="max-h-32 overflow-y-auto text-sm whitespace-pre-wrap text-muted">
              {proposal.preview}
            </p>
            <Button
              size="sm"
              className="justify-self-start"
              disabled={locked}
              onClick={() => {
                setError(null);
                setPending(proposal);
              }}
            >
              Review action
            </Button>
          </div>
        ))}
      {error ? <Banner tone="error" title={describeError(error)} /> : null}
      {pending ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open && !locked) void decide(pending, false);
          }}
          title={pending.title}
          description={
            <span className="block max-h-48 overflow-y-auto whitespace-pre-wrap">
              {pending.preview}
            </span>
          }
          destructive={false}
          confirmLabel="Approve action"
          cancelLabel="Decline action"
          busy={locked}
          onConfirm={() => void decide(pending, true)}
        />
      ) : null}
    </div>
  );
}

function historyFor(turns: AssistantMessage[], question: AssistantMessage, excerpt: string) {
  const messages = [question];
  let remaining = 24_000 - question.content.length - excerpt.length;
  for (const turn of turns.slice(-10).reverse()) {
    if (turn.content.length > remaining) break;
    messages.unshift(turn);
    remaining -= turn.content.length;
  }
  return messages;
}

export function AssistantChatPanel({
  visible,
  setup,
  config,
  model,
  changeModel,
  manage,
}: Readonly<{
  visible: boolean;
  setup: AssistantSetupStatus;
  config: AssistantConfig;
  model: string;
  changeModel: (model: string) => void;
  manage: () => void;
}>) {
  const history = useAssistantConversation(visible && config.rememberChat);
  const persist = useSaveAssistantConversation();
  const save = usePasteText();
  const [local, setLocal] = useState<AssistantSaved | null>(null);
  const [draft, setDraft] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [context, shareContext] = useState(true);
  const [appTools, useAppTools] = useState(false);
  const [pending, setPending] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [partial, setPartial] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reply, setReply] = useState<AssistantReply | null>(null);
  const controller = useRef<AbortController | null>(null);
  const screen = useScreenContext();
  const turns = local?.turns ?? history.data?.turns ?? EMPTY;
  const conversation = local ? local.id : (history.data?.id ?? null);
  const restoringChat = config.rememberChat && !history.data;
  const writingOnly = !appToolsAvailable(config, setup, model);
  const latest = turns.findLast((turn) => turn.role === 'assistant');
  const chapter = useChapterInsertion();
  const screenLabel = 'Current screen: ' + screen.screen + (chapter ? ' · ' + chapter.title : '');
  const displayedError = errorForTurn(error, save.error, persist.error);

  function store(next: AssistantMessage[], id: string | null) {
    const value = { id, turns: next.slice(-50) };
    setLocal(value);
    if (config.rememberChat || next.length === 0) persist.mutate({ id, turns: next.slice(-8) });
  }

  async function send() {
    if (!draft.trim() || pending || deciding) return;
    const question: AssistantMessage = { role: 'user', content: draft.trim() };
    const reference = excerpt.trim();
    const id = conversation ?? crypto.randomUUID().replaceAll('-', '');
    const request = new AbortController();
    controller.current = request;
    setPending(true);
    setError(null);
    setPartial('');
    setWorking(false);
    try {
      const result = await streamAssistant(
        {
          model,
          provider: setup.runtime.provider,
          conversationId: id,
          messages: historyFor(turns, question, reference),
          selectedText: reference,
          context: context ? screen : null,
          useAppTools: !writingOnly && appTools,
        },
        request.signal,
        (event) => {
          if (event.type === 'working') setWorking(true);
          else setPartial((previous) => previous + event.text);
        },
      );
      store([...turns, question, { role: 'assistant', content: result.content }], id);
      setReply(result);
      setDraft('');
    } catch (failure) {
      if (!request.signal.aborted) setError(failure);
    } finally {
      setPending(false);
      setPartial('');
      setWorking(false);
      controller.current = null;
    }
  }

  function clear() {
    store([], null);
    setDraft('');
    setExcerpt('');
    setError(null);
    setReply(null);
    save.reset();
  }

  return (
    <div hidden={!visible} className="space-y-3 p-4">
      <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Local model">
          {({ id }) => (
            <Select
              id={id}
              value={model}
              onChange={(event) => changeModel(event.target.value)}
              disabled={pending || deciding}
            >
              {setup.verified.map((item) => (
                <option key={item.model}>{item.model}</option>
              ))}
            </Select>
          )}
        </Field>
        <Button size="sm" disabled={pending || deciding} onClick={manage}>
          Manage models
        </Button>
      </div>
      <AppToolsPermission writingOnly={writingOnly} enabled={appTools} change={useAppTools} />
      <div role="log" aria-label="Conversation" className="grid max-h-80 gap-2 overflow-y-auto">
        {turns.map((turn, index) => (
          <div key={index} className="rounded-lg bg-surface-2 p-2 text-sm">
            <span className="font-medium">{turn.role === 'user' ? 'You' : 'Assistant'}</span>
            <p className="mt-1 break-words whitespace-pre-wrap">{turn.content}</p>
          </div>
        ))}
      </div>
      <AssistantChatProgress partial={partial} pending={pending} working={working} />
      {reply && conversation ? (
        <ToolResults
          key={reply.proposals.map(({ ticket }) => ticket).join(',')}
          reply={reply}
          conversationId={conversation}
          generating={pending}
          busy={deciding}
          setBusy={setDeciding}
          onOutcome={(outcome) => {
            if (outcome.content)
              store([...turns, { role: 'assistant', content: outcome.content }], conversation);
            setReply({ ...reply, results: [...reply.results, ...outcome.results] });
          }}
        />
      ) : null}
      {restoringChat ? (
        <SavedChatStatus
          loading={history.isFetching}
          error={history.error}
          retry={() => void history.refetch()}
        />
      ) : (
        <AssistantChatComposer
          draft={draft}
          setDraft={setDraft}
          excerpt={excerpt}
          setExcerpt={setExcerpt}
          context={context}
          shareContext={shareContext}
          screenLabel={screenLabel}
          pending={pending}
          actionPending={deciding}
          retry={Boolean(error)}
          saving={save.isPending}
          send={() => void send()}
          stop={() => controller.current?.abort()}
          clear={clear}
        />
      )}
      {displayedError ? <Banner tone="error" title={displayedError} /> : null}
      {latest ? (
        <div className="flex flex-wrap items-start gap-2">
          <Button
            size="sm"
            loading={save.isPending}
            onClick={() => save.mutate({ title: 'Writing assistant draft', text: latest.content })}
          >
            Save reply to Library
          </Button>
          <InsertReply key={turns.length + latest.content} reply={latest.content} />
        </div>
      ) : null}
      {save.data ? (
        <Link to={'/read/' + save.data.id} className="text-sm text-accent-text underline">
          Open saved draft
        </Link>
      ) : null}
    </div>
  );
}

function SavedChatStatus({
  loading,
  error,
  retry,
}: Readonly<{ loading: boolean; error: Error | null; retry: () => void }>) {
  if (loading || !error) return <StatusRegion>Loading saved chat…</StatusRegion>;
  return (
    <Banner tone="error" title="Couldn’t load your saved chat">
      <p>{describeError(error)}</p>
      <Button size="sm" className="mt-2" onClick={retry}>
        Retry saved chat
      </Button>
    </Banner>
  );
}

function appToolsAvailable(config: AssistantConfig, setup: AssistantSetupStatus, model: string) {
  return Boolean(
    config.allowAppActions && setup.verified.find((item) => item.model === model)?.toolsVerified,
  );
}

function errorForTurn(...errors: unknown[]) {
  const first = errors.find(Boolean);
  return first ? describeError(first) : null;
}

function AppToolsPermission({
  writingOnly,
  enabled,
  change,
}: Readonly<{ writingOnly: boolean; enabled: boolean; change: (value: boolean) => void }>) {
  if (writingOnly)
    return (
      <p className="text-xs text-muted">
        Writing-only mode. Manage models to enable verified app actions.
      </p>
    );
  return (
    <Switch
      label="Use app tools"
      checked={enabled}
      onCheckedChange={change}
      description="Use this for requests such as finding books or opening a manuscript."
    />
  );
}

function AssistantChatProgress({
  partial,
  pending,
  working,
}: Readonly<{ partial: string; pending: boolean; working: boolean }>) {
  return (
    <>
      {partial ? (
        <p className="rounded-lg bg-surface-2 p-2 text-sm break-words whitespace-pre-wrap">
          {partial}
        </p>
      ) : null}
      {pending ? (
        <StatusRegion>
          {working ? 'Checking app actions…' : 'Preparing a local reply…'}
        </StatusRegion>
      ) : null}
    </>
  );
}
