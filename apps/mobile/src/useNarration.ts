// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep the phone reader in step with its device speech engine.
 * Scope: Foreground passages, native playback sessions, deadlines and remote controls.
 * Does NOT belong: Faking audio progress, starting playback without a user gesture or saving text.
 */

import { useEffect, useRef, useState } from 'react';
import { send, type Reply, type Transport } from './native';
import { boundedRate } from './reader';

export type PlaybackEvents = {
  move: (index: number) => void;
  finished: (queued: boolean) => void;
  slept: () => void;
};
type Controls = { rate: number; voice: string; available: boolean };
type Phase = 'idle' | 'starting' | 'playing' | 'paused';
export const queueLimit = 20_000;

function finalPosition(msg: Reply, length: number, events: PlaybackEvents) {
  // A terminal callback may be the only message delivered after screen lock.
  if (msg.event !== 'slept' && msg.event !== 'interrupted' && msg.event !== 'error') return;
  const index = msg.index;
  if (
    msg.id !== undefined &&
    index !== undefined &&
    Number.isInteger(index) &&
    index >= 0 &&
    index < length
  )
    events.move(index);
}

function useWatchdog() {
  const watchdog = useRef(0);
  const waiting = useRef(false);
  function confirmed() {
    window.clearTimeout(watchdog.current);
    waiting.current = false;
  }
  useEffect(
    () => () => {
      window.clearTimeout(watchdog.current);
      send({ action: 'stop' });
    },
    [],
  );
  function arm(delay: number, expire: () => void) {
    waiting.current = true;
    window.clearTimeout(watchdog.current);
    watchdog.current = window.setTimeout(expire, delay);
  }
  return {
    confirmed,
    arm,
    pending: () => waiting.current,
    suspend: () => window.clearTimeout(watchdog.current),
  };
}

export function useNarration(
  events: PlaybackEvents,
  controls: Controls,
  setError: (message: string) => void,
) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [background, setBackground] = useState(false);
  const sequence = useRef(0);
  const queueLength = useRef(0);
  const { pending, suspend, confirmed, arm } = useWatchdog();
  function reset() {
    ++sequence.current;
    confirmed();
    queueLength.current = 0;
    setPhase('idle');
  }
  function stop() {
    reset();
    send({ action: 'stop' });
  }
  function stalled() {
    const hint = queueLength.current
      ? 'Check your voice or turn off background playback and try again.'
      : 'Check your device voice and play again.';
    stop();
    setError('Speech stopped. ' + hint + ' (PLAY)');
  }
  function guard(delay: number) {
    const id = sequence.current;
    arm(delay, () => {
      if (sequence.current === id) stalled();
    });
  }
  function speak(
    rows: readonly { words: string }[],
    index: number,
    sleepMs: number,
    queue = background,
  ) {
    stop();
    if (!controls.available) {
      setError('Install an offline system voice and try again.');
      return;
    }
    if (queue && rows.length > queueLimit) {
      setError('Use a shorter excerpt or turn off background playback to read this many passages.');
      return;
    }
    const options = {
      id: sequence.current,
      voice: controls.voice,
      rate: boundedRate(controls.rate),
    };
    setPhase('starting');
    setError('');
    guard(queue ? 42000 : 12000);
    if (queue) {
      queueLength.current = rows.length;
      send({ action: 'queue', ...options, passages: rows.map((r) => r.words), index, sleepMs });
    } else {
      send({ action: 'speak', ...options, text: rows[index]!.words });
    }
  }
  function transport(command: Transport) {
    if (queueLength.current) {
      guard(25000);
      send({ action: 'transport', id: sequence.current, command });
    }
  }
  function timer(sleepMs: number) {
    if (queueLength.current) send({ action: 'timer', id: sequence.current, sleepMs });
  }
  function position(msg: Extract<Reply, { event: 'position' }>) {
    if (!queueLength.current) return;
    if (!Number.isInteger(msg.index) || msg.index < 0 || msg.index >= queueLength.current) {
      stalled();
      return;
    }
    confirmed();
    setPhase(msg.paused ? 'paused' : 'playing');
    events.move(msg.index);
  }
  function receive(msg: Reply) {
    if ('id' in msg && msg.id !== undefined && msg.id !== sequence.current) return true;
    const queued = queueLength.current > 0;
    if (queued) finalPosition(msg, queueLength.current, events);
    switch (msg.event) {
      case 'position':
        position(msg);
        break;
      case 'started':
        setPhase('playing');
        guard(240000);
        break;
      case 'done':
        reset();
        events.finished(queued);
        break;
      case 'slept':
        reset();
        events.slept();
        break;
      case 'interrupted':
        stop();
        break;
      case 'background':
        if (queued) suspend();
        else stop();
        break;
      case 'foreground':
        // If the web view slept during startup, allow the native state reply to arrive first.
        if (queued && pending()) guard(12000);
        return false;
      default:
        return false;
    }
    return true;
  }
  return {
    stop,
    speak,
    transport,
    timer,
    receive,
    background,
    toggleBackground(rows: readonly { words: string }[], index: number, sleepMs: number) {
      if (phase === 'playing') speak(rows, index, sleepMs, !background);
      else stop();
      setBackground(!background);
    },
    queued: background && phase !== 'idle',
    playing: phase === 'starting' || phase === 'playing',
    starting: phase === 'starting',
  };
}
