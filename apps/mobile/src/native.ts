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
export type Transport = 'pause' | 'resume' | 'next' | 'previous';
export type Request =
  | {
      action: 'queue';
      id: number;
      passages: string[];
      index: number;
      rate: number;
      voice: string;
      sleepMs: number;
    }
  | { action: 'transport'; id: number; command: Transport }
  | { action: 'timer'; id: number; sleepMs: number }
  | { action: 'speak'; id: number; text: string; voice: string; rate: number }
  | { action: 'purchase'; plan: Plan }
  | { action: 'stop' | 'init' | 'restore' | 'manage' | 'refresh' }
  | { action: 'import'; importId?: number }
  | { action: 'share'; text: string; plainText?: boolean };
export type Reply =
  | { event: 'voices'; voices: Voice[] }
  | { event: 'started' | 'done' | 'interrupted' | 'slept'; id: number; index?: number }
  | { event: 'position'; id: number; index: number; paused: boolean }
  | { event: 'error'; code: string; id?: number; index?: number; importId?: number }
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
// Each bundled document accepts replies only for its own initialization. Android posts
// string data to the exact reader origin. iOS supplies an argument to the named callback.
const channel = window.ReaderDevice
  ? Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
  : undefined;

export function listen(receive: (reply: Reply) => void) {
  if (!channel) {
    window.readerReply = receive;
    return () => {
      delete window.readerReply;
    };
  }
  const prefix = channel + ':';
  function message({ data, origin }: MessageEvent<unknown>) {
    if (origin && origin !== 'null' && origin !== location.origin) return;
    if (typeof data !== 'string' || !data.startsWith(prefix)) return;
    let value: Reply;
    try {
      value = JSON.parse(data.slice(prefix.length));
    } catch {
      return;
    }
    if (typeof value?.event === 'string') receive(value);
  }
  window.addEventListener('message', message);
  return () => window.removeEventListener('message', message);
}

export function send(request: Request) {
  const payload = JSON.stringify(request.action === 'init' ? { ...request, channel } : request);
  if (window.ReaderDevice) window.ReaderDevice.send(payload);
  else if (window.webkit?.messageHandlers?.reader)
    window.webkit.messageHandlers.reader.postMessage(payload);
  else if (request.action !== 'stop') window.readerReply?.({ event: 'error', code: 'DEVICE' });
}
