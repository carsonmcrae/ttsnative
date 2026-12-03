// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give enabled interface sounds to shared and native app controls.
 * Scope: Trusted control activations after event handlers have accepted them.
 * Does NOT belong: Editable text, focus changes, narration or asynchronous action results.
 */
import { useEffect } from 'react';
import {
  prepareInterfaceCues,
  stopInterfaceCues,
  type InterfaceCue,
} from '@/lib/interfaceCueAudio';
import { playInterfaceSound, useInterfaceSoundSettings } from '@/lib/interfaceSounds';

type InteractionCue = Exclude<InterfaceCue, 'success' | 'failure' | 'trash'>;

const INTERACTION_CUES = new Set<string>([
  'action',
  'primary',
  'quiet',
  'navigation',
  'toggle',
  'menu',
  'caution',
  'play',
  'pause',
] satisfies InteractionCue[]);

const CONTROLS =
  'a[href], button, summary, input[type="button"], input[type="submit"], [role="button"], [role="link"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role^="menuitem"]';

function unavailable(control: Element): boolean {
  return (
    control.matches(':disabled') ||
    Boolean(control.closest('[aria-disabled="true"], [inert], [data-interface-sound="off"]'))
  );
}

export function interfaceInteraction(
  target: EventTarget | null,
  type: 'click' | 'change',
): InteractionCue | undefined {
  if (!(target instanceof Element)) return;
  if (type === 'change') {
    if (
      target.matches('select, input[type="checkbox"], input[type="radio"]') &&
      !unavailable(target)
    )
      return 'toggle';
    return;
  }

  const control = target.closest(CONTROLS);
  if (!control || unavailable(control)) return;
  if (control.matches('[role="switch"], [role="checkbox"], [role="radio"], [aria-pressed]'))
    return 'toggle';
  if (control.matches('[role^="menuitem"], [aria-haspopup], [aria-expanded], summary'))
    return 'menu';
  if (control.matches('[aria-current="page"]')) return;
  if (control.matches('a[href], [role="link"], [role="tab"]')) return 'navigation';
  const explicit = control.getAttribute('data-interface-sound');
  if (explicit && INTERACTION_CUES.has(explicit)) return explicit as InteractionCue;
  return 'action';
}

function clickedNavigation(target: EventTarget | null): string | undefined {
  if (!(target instanceof Element)) return;
  return target.closest<HTMLAnchorElement>('a[href]')?.href;
}

/** React Router prevents the native link default when it commits the requested SPA destination. */
export function acceptedInterfaceInteraction(
  event: Pick<Event, 'defaultPrevented'>,
  destination: string | undefined,
  before: string,
  after: string,
): boolean {
  return !event.defaultPrevented || (destination === after && before !== after);
}

export function InterfaceSoundEvents() {
  const { enabled, volume } = useInterfaceSoundSettings();
  const audible = enabled && volume > 0;
  useEffect(() => {
    const stopWhenHidden = () => {
      if (document.hidden) stopInterfaceCues();
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    window.addEventListener('pagehide', stopInterfaceCues);
    return () => {
      document.removeEventListener('visibilitychange', stopWhenHidden);
      window.removeEventListener('pagehide', stopInterfaceCues);
      stopInterfaceCues();
    };
  }, []);
  useEffect(() => {
    if (!audible) return;
    let queued: number | undefined;
    let sequence = 0;
    const play = (event: Event, type: 'click' | 'change') => {
      if (!event.isTrusted || event.defaultPrevented || document.hidden) return;
      const cue = interfaceInteraction(event.target, type);
      if (!cue) return;
      const before = window.location.href;
      const destination = type === 'click' ? clickedNavigation(event.target) : undefined;
      const id = ++sequence;
      const ready = prepareInterfaceCues();
      window.clearTimeout(queued);
      // A new task runs after native and React handlers, even for a trusted click. Preparing audio
      // in the gesture keeps browsers with strict autoplay rules able to play an accepted cue.
      queued = window.setTimeout(() => {
        if (!acceptedInterfaceInteraction(event, destination, before, window.location.href)) return;
        void ready.then((armed) => {
          if (armed && id === sequence) playInterfaceSound(cue);
        });
      }, 0);
    };
    const click = (event: MouseEvent) => play(event, 'click');
    const change = (event: Event) => play(event, 'change');
    document.addEventListener('click', click, true);
    document.addEventListener('change', change, true);
    return () => {
      document.removeEventListener('click', click, true);
      document.removeEventListener('change', change, true);
      sequence += 1;
      window.clearTimeout(queued);
      stopInterfaceCues();
    };
  }, [audible]);
  return null;
}
