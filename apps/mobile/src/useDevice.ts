// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Play a single bounded passage at a time and reconcile native callbacks.
 * Scope: Speech progress, interruption, timeouts and subscription refresh.
 * Does NOT belong: Server access and persisted purchase decisions.
 */

import { useState, useEffect, useRef, useEffectEvent } from 'react';
import { listen, send, type Request, type Reply, type Store, type Voice } from './native';
import { boundedRate } from './reader';

const hints: Record<string, string> = {
  VOICE: 'Install an offline system voice and try again.',
  DEVICE: 'Open this reader inside the TTSNative phone app.',
  FILE: 'Choose UTF-8 text, Markdown, a text PDF or a TTSNative reader copy.',
  FILE_LIMIT:
    'Choose a file up to 4 MB. PDFs need at most 500 pages and 500,000 characters. Try a smaller excerpt.',
  PDF_INVALID: 'This PDF could not be read. Check it opens in a PDF reader and try a fresh copy.',
  PDF_NO_TEXT:
    'This PDF has no readable text. Use OCR on scans, then try again. No pages were imported.',
  PDF_PROTECTED:
    'This PDF is protected. Choose a readable, unrestricted copy you have permission to use.',
  PDF_UNAVAILABLE:
    'PDF reading requires Android 15 or later with current system components. Check for Google Play system updates or open a text copy.',
  PDF_TIMEOUT: 'Reading took too long. Try a smaller document or a local text copy.',
  BUSY: 'The store is still updating. Try again in a moment.',
  BILLING: 'Check your store connection, then restore purchases.',
  PENDING: 'Your purchase is pending. Check again when the store confirms it.',
  PLAY: 'Speech stopped. Check your device voice and play again.',
  WAIT: 'This is taking longer than expected. Check the result before trying again.',
};
function stale(reply: Reply, active: number) {
  return 'id' in reply && reply.id !== undefined && reply.id !== active;
}
function useRequests() {
  const [busy, setBusy] = useState('');
  const [{ error, retryFile }, setProblem] = useState({ error: '', retryFile: false });
  const [importing, setImporting] = useState(false);
  function setError(message: string, file = false) {
    setProblem({ error: message, retryFile: file });
  }
  const pending = useRef<Request['action'] | null>(null);
  const importId = useRef(0);
  const timeout = useRef(0);
  useEffect(() => () => window.clearTimeout(timeout.current), []);
  function request(req: Request, desc: string) {
    if (pending.current) return;
    pending.current = req.action;
    setBusy(desc);
    setError('');
    timeout.current = window.setTimeout(() => {
      complete();
      setError(hints.WAIT!, req.action === 'import');
    }, 60000);
    if (req.action === 'import') {
      setImporting(true);
      importId.current++;
      send({ ...req, importId: importId.current });
    } else send(req);
  }
  function complete() {
    pending.current = null;
    setImporting(false);
    window.clearTimeout(timeout.current);
    setBusy('');
  }
  // A provider can finish after the timeout, including during a subsequent import.
  function staleFile(reply: Reply) {
    return (
      'importId' in reply &&
      reply.importId !== undefined &&
      (pending.current !== 'import' || reply.importId !== importId.current)
    );
  }
  return {
    error,
    retryFile,
    importing,
    setError,
    busy,
    setBusy,
    pending,
    complete,
    request,
    staleFile,
  };
}
export function useDevice(
  onDone: () => void,
  onFile: (reply: Extract<Reply, { event: 'file' }>) => void,
) {
  const [voices, setVoices] = useState<Voice[]>([]);
  const [voice, setVoice] = useState('');
  const [rate, setRate] = useState(1);
  const [store, setStore] = useState<Store>({ active: false, prices: {} });
  const operation = useRequests();
  const { pending, complete, setError, request } = operation;
  const [playing, setPlaying] = useState(false);
  const [starting, setStarting] = useState(false);
  const active = useRef(0);
  const playingTimeout = useRef(0);
  function stop() {
    active.current++;
    window.clearTimeout(playingTimeout.current);
    setPlaying(false);
    setStarting(false);
    send({ action: 'stop' });
  }
  function speak(text: string) {
    if (!voices.length) {
      setError(hints.VOICE!);
      return;
    }
    stop();
    setPlaying(true);
    setStarting(true);
    setError('');
    const id = active.current;
    playingTimeout.current = window.setTimeout(() => {
      if (id === active.current) {
        stop();
        setError(hints.PLAY!);
      }
    }, 12000);
    send({ action: 'speak', voice, rate: boundedRate(rate), id, text });
  }
  function refreshStore(reply: Extract<Reply, { event: 'store' }>) {
    setStore(reply.store);
    if (reply.completed === pending.current) complete();
  }
  function fail(reply: Extract<Reply, { event: 'error' }>) {
    const file = reply.id === undefined && pending.current === 'import';
    if (reply.id !== undefined) stop();
    else complete();
    setError((hints[reply.code] ?? hints.PLAY!) + ' (' + reply.code + ')', file);
  }
  function foundVoices(options: Voice[]) {
    setVoices(options);
    if (pending.current === 'init') complete();
    if (!options.length) setError(hints.VOICE!);
    if (!options.some((v) => v.id === voice)) setVoice('');
  }
  const receive = useEffectEvent((reply: Reply) => {
    if (stale(reply, active.current) || operation.staleFile(reply)) return;
    switch (reply.event) {
      case 'voices':
        foundVoices(reply.voices);
        break;
      case 'store':
        refreshStore(reply);
        break;
      case 'error':
        fail(reply);
        break;
      case 'started':
        setStarting(false);
        window.clearTimeout(playingTimeout.current);
        playingTimeout.current = window.setTimeout(() => {
          stop();
          setError(hints.PLAY!);
        }, 240000);
        break;
      case 'done':
        window.clearTimeout(playingTimeout.current);
        active.current++;
        onDone();
        break;
      case 'interrupted':
      case 'background':
        stop();
        break;
      case 'foreground':
        send({ action: 'refresh' });
        break;
      case 'importing':
        if (pending.current === 'import') operation.setBusy('Reading file on this device…');
        break;
      case 'file':
        complete();
        onFile(reply);
        break;
      default:
        complete();
    }
  });
  const initialize = useEffectEvent(() => request({ action: 'init' }, 'Finding local voices…'));
  useEffect(() => {
    const unsubscribe = listen((msg) => receive(msg));
    const initial = window.setTimeout(() => initialize(), 0);
    return () => {
      window.clearTimeout(initial);
      unsubscribe();
      window.clearTimeout(playingTimeout.current);
      send({ action: 'stop' });
    };
  }, []);
  return {
    store,
    voice,
    setVoice,
    voices,
    rate,
    setRate,
    error: operation.error,
    importing: operation.importing,
    retryFile: operation.retryFile,
    setError,
    playing,
    stop,
    speak,
    request,
    busy: operation.busy || (starting ? 'Starting device speech…' : ''),
  };
}
