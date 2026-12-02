// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Apply approved local assistant actions in the active browser window.
 * Scope: Valid same-app URLs and a one-use playback handoff to the normal Reader.
 * Does NOT belong: Model responses, assistant confirmation, or starting audio directly.
 */
import type { NavigateFunction } from 'react-router';

export interface AssistantBrowserAction {
  kind: 'navigate' | 'resume';
  path: string;
  documentId?: string | null;
  voiceId?: string | null;
  segmentIndex?: number | null;
}

interface ApprovedRead {
  key: string;
  documentId: string;
  voiceId: string | null;
  segmentIndex: number;
  expires: number;
}

let pending: ApprovedRead | undefined;

const route =
  /^\/(?:library|explore|voices|studio|exports|help|settings|write|(?:read|write)\/[0-9a-f]{32})$/u;
const identifier = /^[0-9a-f]{32}$/u;
const voice = /^[a-z0-9_.:-]{1,120}$/iu;

function localRoute(path: string): boolean {
  const delimiter = path.search(/[?#]/u);
  const pathname = delimiter < 0 ? path : path.slice(0, delimiter);
  if (path.length > 300 || !route.test(pathname)) return false;
  const url = new URL(path, 'http://127.0.0.1');
  if (url.hash && (url.pathname !== '/settings' || !/^#[a-z][a-z0-9-]{0,39}$/u.test(url.hash))) {
    return false;
  }
  if (!url.search) return true;
  return (
    url.pathname === '/voices' &&
    Array.from(url.searchParams).length === 1 &&
    Boolean(url.searchParams.get('language')?.trim())
  );
}

/** Call from the confirmation handler with the server's result, after successful approval. */
export function applyAssistantBrowserAction(
  action: AssistantBrowserAction,
  navigate: NavigateFunction,
): boolean {
  if (!localRoute(action.path)) return false;
  if (action.kind === 'navigate') {
    void navigate(action.path);
    return true;
  }
  const { documentId, voiceId = null, segmentIndex } = action;
  if (
    !documentId ||
    !identifier.test(documentId) ||
    action.path !== `/read/${documentId}` ||
    (voiceId !== null && !voice.test(voiceId)) ||
    segmentIndex == null ||
    !Number.isSafeInteger(segmentIndex) ||
    segmentIndex < 0 ||
    segmentIndex > 2_000_000
  )
    return false;
  const key = crypto.randomUUID();
  pending = { key, documentId, voiceId, segmentIndex, expires: Date.now() + 60_000 };
  void navigate(action.path, { state: { assistantReadKey: key } });
  return true;
}

export function takeAssistantRead(key: unknown, documentId: string): ApprovedRead | undefined {
  if (pending?.key !== key || pending?.documentId !== documentId) return;
  const request = pending;
  pending = undefined;
  if (request.expires > Date.now()) return request;
}
