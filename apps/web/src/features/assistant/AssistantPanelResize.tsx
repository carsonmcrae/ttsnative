// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Resize the assistant while keeping it attached to the lower edge of the app.
 * Scope: Bounded pointer, keyboard and preset sizing.
 * Does NOT belong: Assistant setup or conversation state.
 */
import { GripVertical, Maximize2, Minimize2 } from 'lucide-react';
import { type CSSProperties, type RefObject, useRef, useState } from 'react';
import { IconButton } from '@/components/ui/Button';

const DEFAULT_WIDTH = 448;
const WIDE_WIDTH = 672;
const KEY_STEPS = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
} as const;

export function useAssistantPanelSize(panel: RefObject<HTMLDialogElement | null>) {
  const drag = useRef<{ x: number; y: number; width: number; height: number }>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [height, setHeight] = useState<number>();
  const changed = width !== DEFAULT_WIDTH || height != null;

  function resize(nextWidth: number, nextHeight: number) {
    setWidth(Math.max(360, Math.min(880, nextWidth)));
    setHeight(Math.max(320, Math.min(860, nextHeight)));
  }

  const handle = (
    <button
      type="button"
      aria-label="Resize assistant with arrow keys"
      title="Drag to resize the assistant"
      className="absolute inset-y-1 left-0.5 hidden w-5 cursor-nwse-resize touch-none items-center justify-center rounded text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent sm:flex"
      onPointerDown={(event) => {
        if (event.button !== 0 || !panel.current) return;
        const bounds = panel.current.getBoundingClientRect();
        drag.current = {
          x: event.clientX,
          y: event.clientY,
          width: bounds.width,
          height: bounds.height,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (start)
          resize(start.width + start.x - event.clientX, start.height + start.y - event.clientY);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onKeyDown={(event) => {
        const direction = KEY_STEPS[event.key as keyof typeof KEY_STEPS];
        if (!direction || !panel.current) return;
        const bounds = panel.current.getBoundingClientRect();
        const step = event.shiftKey ? 80 : 24;
        resize(bounds.width + direction[0] * step, bounds.height + direction[1] * step);
        event.preventDefault();
      }}
    >
      <GripVertical size={15} aria-hidden="true" />
    </button>
  );
  const preset = (
    <IconButton
      size="sm"
      label={changed ? 'Restore assistant size' : 'Expand assistant'}
      className="hidden sm:inline-flex"
      icon={changed ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
      onClick={() => {
        setWidth(changed ? DEFAULT_WIDTH : WIDE_WIDTH);
        setHeight(undefined);
      }}
    />
  );
  const style = {
    '--assistant-width': width + 'px',
    '--assistant-height': height ? height + 'px' : 'auto',
  } as CSSProperties;
  return { style, handle, preset };
}
