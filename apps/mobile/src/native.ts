// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Define the phone to native bridge.
 * Scope: Typed messages between bundled pages and installed device services.
 * Does NOT belong: Transport to a TTSNative server or a remote page.
 */

export type Voice = { id: string; name: string };
type Plan = 'monthly' | 'annual';
export type Store = {
  active: boolean;
  supportsPurchases?: boolean;
  issue?: 'PENDING' | 'BILLING' | 'PRICE' | 'VERIFY' | 'ACK' | 'SUSPENDED';
  prices: Partial<Record<Plan, string>>;
};
export type Request =
  | { action: 'speak'; id: number; text: string; voice: string; rate: number }
  | { action: 'purchase'; plan: Plan }
  | { action: 'stop' | 'init' | 'restore' | 'manage' | 'refresh' }
  | { action: 'import'; importId?: number }
  | { action: 'share'; text: string };
export type Reply =
  | { event: 'voices'; voices: Voice[] }
  | { event: 'started' | 'done' | 'interrupted'; id: number }
  | { event: 'error'; code: string; id?: number; importId?: number }
  | { event: 'store'; store: Store; completed?: 'restore' | 'manage' | 'purchase' }
  | { event: 'importing'; importId?: number }
  | {
      event: 'file';
      name: string;
      text: string;
      pdf?: boolean;
      pageOffsets?: number[];
      importId?: number;
    }
  | { event: 'cancelled' | 'background' | 'foreground' | 'shared' };
declare global {
  interface Window {
    readerReply?: (msg: Reply) => void;
    webkit?: { messageHandlers: { reader: { postMessage: (msg: string) => void } } };
    ReaderDevice?: { send: (msg: string) => void };
  }
}
export function send(request: Request) {
  const payload = JSON.stringify(request);
  if (window.ReaderDevice) window.ReaderDevice.send(payload);
  else if (window.webkit?.messageHandlers?.reader)
    window.webkit.messageHandlers.reader.postMessage(payload);
  else if (request.action !== 'stop') window.readerReply?.({ event: 'error', code: 'DEVICE' });
}
