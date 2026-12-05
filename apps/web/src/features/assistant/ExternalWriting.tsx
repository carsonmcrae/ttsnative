// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Obtain informed consent before sending writing data to a custom endpoint.
 * Scope: Verified destination, endpoint-specific consent, and optional recent chat.
 * Does NOT belong: Connecting a provider or making a writing request.
 */
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { StatusRegion } from '@/components/ui/Feedback';
import { Checkbox } from '@/components/ui/Field';
import type { WritingChatModel } from './AssistantChatMode';
import { useCustomConnection } from './queries';

type Sharing = { revision: string | null; consent: boolean; recentChat: boolean };

export function useExternalWriting(model: WritingChatModel | undefined, visible: boolean) {
  const custom = model?.setup.runtime.provider === 'custom';
  const digest = custom
    ? (model.setup.verified.find(({ model: name }) => name === model.name)?.digest ?? null)
    : null;
  const connection = useCustomConnection(visible && custom);
  const scope = visible ? digest : null;
  const [sharing, setSharing] = useState<Sharing>({
    revision: scope,
    consent: false,
    recentChat: false,
  });
  const reset = () => setSharing({ revision: scope, consent: false, recentChat: false });
  if (sharing.revision !== scope) reset();
  if (!custom) return null;
  const matches = digest && connection.data?.revision === digest;
  const destination = matches ? connection.data?.baseUrl : null;
  const choice = sharing.revision === scope ? sharing : null;
  return {
    revision: digest,
    destination,
    loading: connection.isFetching,
    confirmed: Boolean(destination && choice?.consent),
    recentChat: Boolean(choice?.recentChat),
    consent: (consent: boolean) => setSharing({ revision: scope, consent, recentChat: false }),
    includeRecentChat: (recentChat: boolean) => setSharing({ ...sharing, recentChat }),
    refresh: () => {
      void connection.refetch();
    },
    reset,
  };
}

export function ExternalWritingNotice({
  access,
  hasHistory,
}: Readonly<{
  access: NonNullable<ReturnType<typeof useExternalWriting>>;
  hasHistory: boolean;
}>) {
  if (!access.destination)
    return access.loading ? (
      <StatusRegion>Checking the writing destination…</StatusRegion>
    ) : (
      <div className="grid gap-1 text-sm text-muted">
        <p>
          The verified writing destination is unavailable. Check the connection in Manage models.
        </p>
        <Button size="sm" className="justify-self-start" onClick={access.refresh}>
          Check destination again
        </Button>
      </div>
    );
  return (
    <fieldset className="grid gap-2 rounded-lg border border-line p-3 text-sm">
      <legend className="px-1 text-sm font-semibold">External writing connection</legend>
      <p className="break-all text-muted" dir="ltr">
        Sends to <span className="font-medium text-text">{access.destination}</span>
      </p>
      <p className="text-xs text-muted">
        Each request includes your prompt and any excerpt you add. An endpoint on this computer can
        forward requests elsewhere.
      </p>
      <Checkbox
        label="Send writing prompts to this endpoint"
        checked={access.confirmed}
        onCheckedChange={access.consent}
      />
      {access.confirmed && hasHistory ? (
        <Checkbox
          label="Include recent chat, including earlier local turns"
          checked={access.recentChat}
          onCheckedChange={access.includeRecentChat}
        />
      ) : null}
    </fieldset>
  );
}
