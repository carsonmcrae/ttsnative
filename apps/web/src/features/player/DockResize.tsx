// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Resize the docked player with a pointer, wheel, or keyboard.
 * Scope: A bounded player size, responsive viewport limits, and a device-local preference.
 * Does NOT belong: Playback, dock content layout, or app-wide zoom.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';

const SIZE_KEY = 'ttsnative.player.size';
const MIN_SIZE = 100;
const LARGEST_SIZE = 145;
const KEY_STEP = 5;

function limitSize(value: number, max: number): number {
  return Math.max(MIN_SIZE, Math.min(value, max));
}

function viewportLimit(): number {
  // Larger controls need both horizontal space and room above the dock for the current page.
  const available = Math.min(globalThis.innerWidth - 280, globalThis.innerHeight - 340);
  return limitSize(MIN_SIZE + Math.floor(available / 4), LARGEST_SIZE);
}

function listenToViewport(onChange: () => void) {
  globalThis.addEventListener('resize', onChange);
  return () => globalThis.removeEventListener('resize', onChange);
}

function savedSize() {
  const saved = readDeviceSetting(SIZE_KEY);
  return typeof saved === 'number' && Number.isFinite(saved)
    ? limitSize(Math.round(saved), LARGEST_SIZE)
    : undefined;
}

export function useDockSize() {
  const max = useSyncExternalStore(listenToViewport, viewportLimit);
  const [preferred, setPreferred] = useState(savedSize);
  const [preview, setPreview] = useState<number>();
  const commit = useCallback((size?: number) => {
    setPreview(undefined);
    if (size !== undefined) {
      setPreferred(size);
      saveDeviceSetting(SIZE_KEY, size);
    }
  }, []);
  return {
    size: limitSize(preview ?? preferred ?? max, max),
    max,
    resize: setPreview,
    commit,
  };
}

interface Drag {
  pointerId: number;
  startY: number;
  startSize: number;
  size: number;
}

function keyboardSize(key: string, size: number, max: number) {
  switch (key) {
    case 'ArrowUp':
    case 'ArrowRight':
      return limitSize(size + KEY_STEP, max);
    case 'ArrowDown':
    case 'ArrowLeft':
      return limitSize(size - KEY_STEP, max);
    case 'Home':
      return MIN_SIZE;
    case 'End':
      return max;
    default:
      return null;
  }
}

export function DockResizeHandle({
  size,
  max,
  resize,
  commit,
}: Readonly<ReturnType<typeof useDockSize>>) {
  const drag = useRef<Drag | null>(null);
  const grip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = grip.current!;
    function wheel(event: WheelEvent) {
      if (
        drag.current ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        !event.cancelable ||
        Math.abs(event.deltaX) >= Math.abs(event.deltaY)
      )
        return;
      const next = limitSize(size - Math.sign(event.deltaY) * KEY_STEP, max);
      if (next === size) return;
      event.preventDefault();
      commit(next);
    }
    // Cancel the native scroll only after the grip takes a real resize step.
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, [commit, max, size]);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current) return;
    drag.current = { pointerId: event.pointerId, startY: event.clientY, startSize: size, size };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus({ preventScroll: true });
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (current?.pointerId !== event.pointerId) return;
    current.size = limitSize(
      current.startSize + Math.round((current.startY - event.clientY) / 2),
      max,
    );
    resize(current.size);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (current?.pointerId !== event.pointerId) return;
    drag.current = null;
    commit(current.size === current.startSize ? undefined : current.size);
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    const next = keyboardSize(event.key, size, max);
    if (next === null) return;
    event.preventDefault();
    commit(next);
  }

  return (
    <div
      ref={grip}
      role="slider"
      aria-label="Player size"
      aria-orientation="vertical"
      aria-valuemin={MIN_SIZE}
      aria-valuemax={max}
      aria-valuenow={size}
      aria-valuetext={`${size}%`}
      aria-disabled={max === MIN_SIZE || undefined}
      tabIndex={0}
      title="Drag or scroll to resize the player"
      className="group col-start-2 grid h-5 w-28 cursor-ns-resize touch-none place-items-center rounded-[var(--radius-sm)] select-none focus-visible:-outline-offset-2 aria-disabled:cursor-default aria-disabled:opacity-50 pointer-coarse:h-6"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onKeyDown={keyboard}
    >
      <span
        aria-hidden="true"
        className="h-1 w-12 rounded-full bg-subtle group-hover:bg-muted group-focus-visible:bg-accent"
      />
    </div>
  );
}
