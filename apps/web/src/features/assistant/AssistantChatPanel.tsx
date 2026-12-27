// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Conversational access to writing models and verified application actions.
 * Scope: Bounded chat, explicit context sharing, streaming, confirmations and action results.
 * Does NOT belong: Vendor runtime setup or authority to execute raw model output.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { describeError } from '@/api/client';
import { usePasteText } from '@/api/queries';
import type { components } from '@/api/schema.gen';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Switch } from '@/components/ui/Field';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { useChapterInsertion } from '@/features/manuscripts/ChapterInsertion';
import { usePlayer } from '@/features/player/PlayerProvider';
import { reportError } from '@/lib/errorReports';
import { keyedItems } from '@/lib/keyedItems';
import { AssistantChatComposer } from './AssistantChatComposer';
import { AssistantChatMode, CommandWelcome, type WritingChatModel } from './AssistantChatMode';
import { commandTextLimit } from './AssistantSlashCommands';
import { AssistantToolResults } from './AssistantToolResults';
import { ExternalWritingNotice, useExternalWriting } from './ExternalWriting';
import {
  type AssistantConfig,
  type AssistantMessage,
  type AssistantMode,
  type AssistantReply,
  type AssistantSaved,
  type AssistantTurn,
  MODEL_MESSAGE_LIMIT,
  sendAssistantCommand,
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

function historyFor(turns: AssistantMessage[], question: AssistantMessage, excerpt: string) {
  const messages = [question];
  let remaining = 24_000 - question.content.length - excerpt.length;
  for (const turn of turns.slice(-10).reverse()) {
    if (turn.content.length > MODEL_MESSAGE_LIMIT) continue;
    if (turn.content.length > remaining) break;
    messages.unshift(turn);
    remaining -= turn.content.length;
  }
  return messages;
}

function useChatHistory(visible: boolean, rememberChat: boolean) {
  const history = useAssistantConversation(visible && rememberChat);
  const persist = useSaveAssistantConversation();
  const [local, setLocal] = useState<AssistantSaved | null>(null);
  const turns = local?.turns ?? history.data?.turns ?? EMPTY;
  const conversation = local ? local.id : (history.data?.id ?? null);

  function store(next: AssistantMessage[], id: string | null) {
    setLocal({ id, turns: next.slice(-50) });
    if (rememberChat) persist.mutate({ id, turns: next.slice(-8) });
  }

  return {
    history,
    persist,
    turns,
    conversation,
    store,
    restoringChat: rememberChat && !history.data,
  };
}

function useScopedExcerpt(revision: string | null | undefined) {
  const [entry, setEntry] = useState({ revision, text: '' });
  const changed = entry.revision !== revision;
  if (changed) setEntry({ revision, text: '' });
  const excerpt = changed ? '' : entry.text;
  return [excerpt, (text: string) => setEntry({ revision, text })] as const;
}

function useReplyController(
  visible: boolean,
  model: WritingChatModel | undefined,
  revision: string | null | undefined,
) {
  const controllerRef = useRef<AbortController | null>(null);
  const modelName = model?.name;
  const provider = model?.setup.runtime.provider;
  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [visible, modelName, provider, revision],
  );
  return controllerRef;
}

export function AssistantChatPanel({
  visible,
  config,
  settingsPending,
  model,
  onChooseModel,
  onCommands,
}: Readonly<{
  visible: boolean;
  config: AssistantConfig;
  settingsPending: boolean;
  model?: WritingChatModel | undefined;
  onChooseModel: () => void;
  onCommands: () => void;
}>) {
  const { history, persist, turns, conversation, store, restoringChat } = useChatHistory(
    visible,
    config.rememberChat,
  );
  const save = usePasteText();
  const [draft, setDraft] = useState('');
  const external = useExternalWriting(model, visible);
  const [excerpt, setExcerpt] = useScopedExcerpt(external?.revision);
  const [context, setContext] = useState(true);
  const [appTools, setAppTools] = useState(false);
  const [pendingMode, setPendingMode] = useState<AssistantMode | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [partial, setPartial] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reply, setReply] = useState<{ mode: AssistantMode; value: AssistantReply } | null>(null);
  const controllerRef = useReplyController(visible, model, external?.revision);
  const screen = useScreenContext();
  const mode = model ? 'model' : 'commands';
  const pending = pendingMode !== null;
  const actionPending = deciding || settingsPending;
  const needsConsent = external?.confirmed === false;
  const writingOnly = !appToolsAvailable(config, model);
  const latest = latestWritingReply(turns, mode, reply);
  const chapter = useChapterInsertion();
  const screenLabel = describeScreen(screen, chapter?.title, external);

  async function send() {
    if (!draft.trim() || pending || actionPending || needsConsent) return;
    const limit = model ? MODEL_MESSAGE_LIMIT : commandTextLimit(draft);
    if (draft.length > limit) return;
    const question: AssistantMessage = { role: 'user', content: draft.trim() };
    const reference = excerpt.trim();
    const id = conversation ?? crypto.randomUUID().replaceAll('-', '');
    const request = new AbortController();
    controllerRef.current = request;
    setPendingMode(mode);
    setError(null);
    setPartial('');
    setWorking(false);
    try {
      const coordinates = { conversationId: id, context: context ? screen : null };
      const result = model
        ? await streamAssistant(
            {
              ...coordinates,
              ...writingCoordinates(model, external),
              messages: historyFor(turnsForModel(turns, external), question, reference),
              selectedText: reference,
              useAppTools: !writingOnly && appTools,
            },
            request.signal,
            (event) => {
              if (event.type === 'working') setWorking(true);
              else setPartial((previous) => previous + event.text);
            },
          )
        : await sendAssistantCommand({ ...coordinates, command: question.content }, request.signal);
      request.signal.throwIfAborted();
      store([...turns, question, { role: 'assistant', content: result.content }], id);
      setReply({ mode, value: result });
      setDraft('');
    } catch (error_) {
      if (!request.signal.aborted) setError(error_);
    } finally {
      setPendingMode(null);
      setPartial('');
      setWorking(false);
      controllerRef.current = null;
    }
  }

  function clear() {
    store([], null);
    setDraft('');
    setExcerpt('');
    setError(null);
    setReply(null);
    external?.reset();
    save.reset();
  }

  return (
    <div hidden={!visible} className="space-y-3 p-4">
      <AssistantChatMode
        model={model}
        busy={pending || deciding}
        onChooseModel={onChooseModel}
        onCommands={onCommands}
      />
      <ModelPermissions
        mode={mode}
        external={external}
        hasHistory={turns.length > 0}
        writingOnly={writingOnly}
        enabled={appTools}
        change={setAppTools}
      />
      {!model && !turns.length && !pending && !restoringChat ? (
        <CommandWelcome choose={setDraft} />
      ) : null}
      <div role="log" aria-label="Conversation" className="grid max-h-80 gap-2 overflow-y-auto">
        {keyedItems(turns, (turn) => turn.role + ':' + turn.content).map(({ key, item: turn }) => (
          <div key={key} className="rounded-lg bg-surface-2 p-2 text-sm">
            <span className="font-medium">{turn.role === 'user' ? 'You' : 'Assistant'}</span>
            <p className="mt-1 break-words whitespace-pre-wrap">{turn.content}</p>
          </div>
        ))}
      </div>
      <AssistantChatProgress partial={partial} mode={pendingMode} working={working} />
      {reply && conversation ? (
        <AssistantToolResults
          key={reply.mode + ':' + reply.value.proposals.map(({ ticket }) => ticket).join(',')}
          reply={reply.value}
          mode={reply.mode}
          conversationId={conversation}
          generating={pending}
          busy={deciding}
          setBusy={setDeciding}
          onOutcome={(outcome) => {
            if (outcome.content)
              store([...turns, { role: 'assistant', content: outcome.content }], conversation);
            setReply({
              ...reply,
              value: { ...reply.value, results: [...reply.value.results, ...outcome.results] },
            });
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
          visible={visible}
          mode={mode}
          draft={draft}
          setDraft={setDraft}
          excerpt={excerpt}
          setExcerpt={setExcerpt}
          context={context}
          shareContext={setContext}
          screenLabel={screenLabel}
          pending={pending}
          actionPending={actionPending}
          sendDisabled={needsConsent}
          retry={Boolean(error)}
          saving={save.isPending}
          send={() => void send()}
          stop={() => controllerRef.current?.abort()}
          clear={clear}
        />
      )}
      <ChatFailure errors={[error, save.error, persist.error]} />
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

function ChatFailure({ errors }: Readonly<{ errors: readonly unknown[] }>) {
  const error = errors.find(Boolean);
  return error ? <FailureBanner error={error} /> : null;
}

function SavedChatStatus({
  loading,
  error,
  retry,
}: Readonly<{ loading: boolean; error: Error | null; retry: () => void }>) {
  if (loading || !error) return <StatusRegion>Loading saved chat…</StatusRegion>;
  return (
    <Banner tone="error" title="Couldn’t load your saved chat" report={reportError(error, 'query')}>
      <p>{describeError(error)}</p>
      <Button size="sm" className="mt-2" onClick={retry}>
        Retry saved chat
      </Button>
    </Banner>
  );
}

function appToolsAvailable(config: AssistantConfig, model: WritingChatModel | undefined) {
  return Boolean(
    config.allowAppActions &&
    model?.setup.runtime.provider !== 'custom' &&
    model?.setup.verified.find((item) => item.model === model.name)?.toolsVerified,
  );
}

type ExternalAccess = ReturnType<typeof useExternalWriting>;

function describeScreen(
  screen: components['schemas']['AssistantContext'],
  chapter: string | undefined,
  external: ExternalAccess,
) {
  if (external) return null;
  return 'Current screen: ' + screen.screen + (chapter ? ' · ' + chapter : '');
}

function latestWritingReply(
  turns: AssistantMessage[],
  mode: AssistantMode,
  reply: { mode: AssistantMode } | null,
) {
  if (mode === 'model' && reply?.mode !== 'commands')
    return turns.findLast((turn) => turn.role === 'assistant');
}

function turnsForModel(turns: AssistantMessage[], external: ExternalAccess) {
  return external && !external.recentChat ? EMPTY : turns;
}

function writingCoordinates(
  model: WritingChatModel,
  external: ExternalAccess,
): Pick<AssistantTurn, 'model' | 'provider' | 'context' | 'customRevision' | 'confirmCustomData'> {
  const provider = model.setup.runtime.provider;
  const coordinates = { model: model.name, provider };
  return external
    ? { ...coordinates, context: null, customRevision: external.revision, confirmCustomData: true }
    : coordinates;
}

function ModelPermissions({
  mode,
  external,
  hasHistory,
  writingOnly,
  enabled,
  change,
}: Readonly<{
  mode: AssistantMode;
  external: ExternalAccess;
  hasHistory: boolean;
  writingOnly: boolean;
  enabled: boolean;
  change: (value: boolean) => void;
}>) {
  if (external) return <ExternalWritingNotice access={external} hasHistory={hasHistory} />;
  if (mode === 'commands') return null;
  if (writingOnly)
    return (
      <p className="text-xs text-muted">
        Local writing mode. Manage models to enable verified app actions.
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
  working,
  mode,
}: Readonly<{ partial: string; working: boolean; mode: AssistantMode | null }>) {
  return (
    <>
      {partial ? (
        <p className="rounded-lg bg-surface-2 p-2 text-sm break-words whitespace-pre-wrap">
          {partial}
        </p>
      ) : null}
      {mode ? (
        <StatusRegion>
          {working || mode === 'commands' ? 'Checking app actions…' : 'Preparing a reply…'}
        </StatusRegion>
      ) : null}
    </>
  );
}
