// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Preview and confirm actions proposed by the built-in assistant or a local AI model.
 * Scope: Proposal review, decisions routed by origin, approved navigation, and action results.
 * Does NOT belong: Inferring consent, interpreting model output, or managing chat history.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Banner } from '@/components/ui/Feedback';
import { applyAssistantBrowserAction } from '@/features/agent/assistantBrowserAction';
import { keyedItems } from '@/lib/keyedItems';
import { type AssistantMode, type AssistantReply, decideAssistantTool } from './queries';

type Proposal = AssistantReply['proposals'][number];

function resultLabel(status: AssistantReply['results'][number]['status']) {
  if (status === 'completed') return 'Completed';
  return status === 'declined' ? 'Declined' : 'Needs attention';
}

export function AssistantToolResults({
  reply,
  conversationId,
  mode,
  generating,
  busy,
  setBusy,
  onOutcome,
}: Readonly<{
  reply: AssistantReply;
  conversationId: string;
  mode: AssistantMode;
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
      const outcome = await decideAssistantTool(mode, {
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
    } catch (error_) {
      setError(error_);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2">
      {keyedItems(reply.results, ({ tool, status, summary }) =>
        [tool, status, summary].join(':'),
      ).map(({ key, item: { summary, status } }) => (
        <p key={key} className="rounded-lg bg-surface-2 px-3 py-2 text-sm">
          <span className="font-medium">{resultLabel(status)}</span>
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
          size="lg"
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
