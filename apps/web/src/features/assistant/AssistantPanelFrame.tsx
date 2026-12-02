// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Display the floating assistant without changing app navigation.
 * Scope: Focus, dismissal, resizing and assistant header controls.
 * Does NOT belong: Obtaining setup or chat data.
 */
import { BotMessageSquare, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { IconButton } from '@/components/ui/Button';
import { useAssistantPanelSize } from './AssistantPanelResize';

export function AssistantPanelFrame({
  showing,
  close,
  children,
}: Readonly<{
  showing: boolean;
  close: () => void;
  children: ReactNode;
}>) {
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { style, handle, preset } = useAssistantPanelSize(panel);
  useEffect(() => {
    if (showing) heading.current?.focus();
  }, [showing]);
  useEffect(() => {
    const region = panel.current;
    if (!region || !showing) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    }
    region.addEventListener('keydown', dismiss);
    return () => region.removeEventListener('keydown', dismiss);
  }, [close, showing]);

  return (
    <div
      ref={panel}
      id="ttsnative-assistant"
      role="dialog"
      aria-label="TTSNative Assistant"
      hidden={!showing}
      className="absolute inset-x-3 bottom-3 z-30 max-h-[calc(100%_-_1.5rem)] overflow-y-auto rounded-xl border border-line bg-surface shadow-soft sm:left-auto sm:h-(--assistant-height) sm:w-[min(calc(100%_-_1.5rem),var(--assistant-width))]"
      style={style}
    >
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-surface px-3 py-2 sm:pl-7">
        {handle}
        <BotMessageSquare size={17} aria-hidden="true" className="text-accent-text" />
        <h2
          ref={heading}
          tabIndex={-1}
          className="mr-auto text-sm font-semibold focus:outline-none"
        >
          TTSNative Assistant
        </h2>
        <Link to="/settings#local-assistant" className="text-xs text-accent-text">
          Settings
        </Link>
        {preset}
        <IconButton label="Close assistant" icon={<X size={17} />} size="sm" onClick={close} />
      </header>

      {children}
    </div>
  );
}
