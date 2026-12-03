// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Execute an authorized agent request through the reader's existing playback controller.
 * Scope: Waits for the normal reader inputs, consumes each handoff once, and reports actual player
 *   state, including a browser's blocked autoplay. Acknowledgements use only a request capability.
 * Does NOT belong: Synthesis, exporting, or discovering an installed app.
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router';
import type { PlaybackController, PlayerDocument } from '@/features/player/controller';
import { takeAssistantRead } from './assistantBrowserAction';
import { acknowledgeRead, takeReadRequest } from './readRequest';
import type { AgentReadRequest, ReadResult } from './readRequest';

async function playRequest(
  controller: PlaybackController,
  document: PlayerDocument,
  start: number,
  request: Pick<AgentReadRequest, 'documentId' | 'autoplay'> & {
    voiceId?: string | null;
    pace?: number;
  },
): Promise<{ status: ReadResult; errorCode?: string }> {
  let status: ReadResult = 'opened';
  let errorCode: string | undefined;
  try {
    let interrupted = false;
    for (const apply of [
      () => controller.load(document, start, false),
      async () => {
        if (request.voiceId) await controller.setVoice(request.voiceId);
      },
      async () => {
        if (request.pace !== undefined) await controller.setPace(request.pace);
      },
    ]) {
      await apply();
      if (controller.getState().document?.id !== request.documentId) {
        interrupted = true;
        break;
      }
    }
    if (interrupted) {
      status = 'failed';
      errorCode = 'playback_interrupted';
    } else if (request.autoplay) {
      await controller.play();
      const state = controller.getState();
      if (state.document?.id !== request.documentId) {
        status = 'failed';
        errorCode = 'playback_interrupted';
      } else if (state.status === 'playing' || state.status === 'ended') {
        status = 'playing';
      } else if (state.status === 'error') {
        status = 'failed';
        errorCode = 'playback_failed';
      } else {
        status = 'user_action_required';
        errorCode = state.autoplayBlocked ? 'autoplay_blocked' : 'playback_interrupted';
      }
    }
  } catch {
    status = 'failed';
    errorCode = 'playback_failed';
  }
  return { status, ...(errorCode ? { errorCode } : {}) };
}

export function useAgentRead(
  controller: PlaybackController,
  document: PlayerDocument,
  start: number,
  ready: boolean,
): void {
  const { state } = useLocation();
  const assistantKey = (state as { assistantReadKey?: unknown } | null)?.assistantReadKey;
  useEffect(() => {
    if (!ready) return;
    const request = takeReadRequest(document.id);
    if (request) {
      // Consumption precedes async work: React's effect replay cannot start the request twice.
      void playRequest(controller, document, start, request)
        .then(({ status, errorCode }) => acknowledgeRead(request, status, errorCode))
        .catch(() => undefined);
      return;
    }
    const assistant = takeAssistantRead(assistantKey, document.id);
    if (assistant) {
      void playRequest(controller, document, assistant.segmentIndex, {
        ...assistant,
        autoplay: true,
      });
    }
  }, [assistantKey, controller, document, ready, start]);
}

export function useFailedAgentRead(documentId: string | undefined, failed: boolean): void {
  useEffect(() => {
    if (!documentId || !failed) return;
    const request = takeReadRequest(documentId);
    if (request)
      void acknowledgeRead(request, 'failed', 'document_load_failed').catch(() => undefined);
  }, [documentId, failed]);
}
