// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Play a single bounded passage at a time and reconcile native callbacks.
 * Scope: Speech progress, interruption, timeouts and subscription refresh.
 * Does NOT belong: Server access and persisted purchase decisions.
 */

import { useState, useEffect, useRef, useEffectEvent } from 'react';
import { send, type Request, type Reply, type Store, type Voice } from './native';
import { boundedRate } from './reader';

const hints: Record<string, string> = {
  VOICE: 'Install an offline system voice and try again.',
  DEVICE: 'Open this reader inside the TTSNative phone app.',
  FILE: 'Choose a UTF-8 text file, Markdown, or a TTSNative reader copy.',
  BILLING: 'Check your store connection, then restore purchases.',
  PENDING: 'Your purchase is pending. Check again when the store confirms it.',
  PLAY: 'Speech stopped. Check your device voice and play again.',
  WAIT: 'This is taking longer than expected. Check the result before trying again.',
};
function stale(reply: Reply, active: number) {
  return 'id' in reply && reply.id !== undefined && reply.id !== active;
}
export function useDevice(onDone: () => void, onFile: (name: string, text: string) => void) {
  const [voices, setVoices] = useState<Voice[]>([]);
  const [voice, setVoice] = useState('');
  const [rate, setRate] = useState(1);
  const [store, setStore] = useState<Store>({ active: false, prices: {} });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const active = useRef(0);
  const timeout = useRef(0);
  const playingTimeout = useRef(0);
  function stop() {
    active.current++;
    window.clearTimeout(playingTimeout.current);
    setPlaying(false);
    send({ action: 'stop' });
  }
  function request(req: Request, desc: string) {
    window.clearTimeout(timeout.current);
    setBusy(desc);
    setError('');
    timeout.current = window.setTimeout(() => {
      setBusy('');
      setError(hints.WAIT!);
    }, 60000);
    send(req);
  }
  function speak(text: string) {
    if (!voices.length) {
      setError(hints.VOICE!);
      return;
    }
    stop();
    setPlaying(true);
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
  function complete() {
    window.clearTimeout(timeout.current);
    setBusy('');
  }
  const receive = useEffectEvent((reply: Reply) => {
    if (stale(reply, active.current)) return;
    switch (reply.event) {
      case 'voices':
        setVoices(reply.voices);
        if (!reply.voices.length) setError(hints.VOICE!);
        break;
      case 'store':
        setStore(reply.store);
        complete();
        break;
      case 'error':
        if (reply.id !== undefined) stop();
        complete();
        setError((hints[reply.code] ?? hints.PLAY!) + ' (' + reply.code + ')');
        break;
      case 'started':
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
      case 'file':
        complete();
        onFile(reply.name, reply.text);
        break;
      default:
        complete();
    }
  });
  useEffect(() => {
    window.readerReply = (msg) => receive(msg);
    const initial = window.setTimeout(
      () => request({ action: 'init' }, 'Finding local voices…'),
      0,
    );
    return () => {
      window.clearTimeout(initial);
      delete window.readerReply;
      window.clearTimeout(timeout.current);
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
    error,
    setError,
    playing,
    stop,
    speak,
    request,
    busy,
  };
}
