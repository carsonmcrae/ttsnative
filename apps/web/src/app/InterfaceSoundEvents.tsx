// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give enabled interface sounds to shared and native app controls.
 * Scope: Trusted control activations and silent audio preparation for asynchronous outcomes.
 * Does NOT belong: Editable text, focus changes, narration or asynchronous action results.
 */
import { useEffect } from 'react';
import {
  prepareInterfaceCues,
  setInterfaceCueVolume,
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

  const control = target.closest<HTMLElement>(CONTROLS);
  if (!control || unavailable(control)) return;
  if (control.matches('[role="switch"], [role="checkbox"], [role="radio"], [aria-pressed]'))
    return 'toggle';
  if (control.matches('[role^="menuitem"], [aria-haspopup], [aria-expanded], summary'))
    return 'menu';
  if (control.matches('[aria-current="page"]')) return;
  if (control.matches('a[href], [role="link"], [role="tab"]')) return 'navigation';
  const explicit = control.dataset.interfaceSound;
  if (explicit && INTERACTION_CUES.has(explicit)) return explicit as InteractionCue;
  return 'action';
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

const OPERATION_CONTROLS =
  'button[type="submit"], input[type="submit"], [data-interface-outcome], button[data-interface-sound="primary"], button[data-interface-sound="caution"]';

export function isOutcomeGesture(event: Event): boolean {
  const target = event.target;
  if (!(target instanceof Element)) return false;
  if (event.type === 'drop') {
    return Boolean(
      target.closest('[data-interface-file-drop]') &&
      (event as DragEvent).dataTransfer?.files.length,
    );
  }
  if (event.type === 'change') {
    return (
      target instanceof HTMLInputElement &&
      target.type === 'file' &&
      Boolean(target.files?.length) &&
      !unavailable(target)
    );
  }
  if (event.type === 'submit') return target.matches('form') && !unavailable(target);
  const control = target.closest(CONTROLS);
  return Boolean(
    control &&
    control.matches(OPERATION_CONTROLS) &&
    !unavailable(control) &&
    !control.matches('[aria-haspopup], [aria-expanded], [role="tab"], [role="switch"]'),
  );
}

export function InterfaceSoundEvents() {
  const { mode, volume } = useInterfaceSoundSettings();
  const audible = mode !== 'off' && volume > 0;
  useEffect(() => {
    const stopWhenHidden = () => {
      if (document.hidden) stopInterfaceCues();
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    globalThis.addEventListener('pagehide', stopInterfaceCues);
    return () => {
      document.removeEventListener('visibilitychange', stopWhenHidden);
      globalThis.removeEventListener('pagehide', stopInterfaceCues);
      stopInterfaceCues();
    };
  }, []);
  useEffect(() => {
    setInterfaceCueVolume(volume);
  }, [volume]);
  useEffect(() => {
    if (audible) return stopInterfaceCues;
  }, [audible]);
  useEffect(() => {
    if (!audible) return;
    let queued: ReturnType<typeof globalThis.setTimeout> | undefined;
    let sequence = 0;
    const play = (event: Event) => {
      const { type, target } = event;
      if (!event.isTrusted || event.defaultPrevented || document.hidden) return;
      if (!(target instanceof Element)) return;
      const operation = isOutcomeGesture(event);
      if (mode === 'minimal' || (type !== 'click' && type !== 'change')) {
        if (operation) void prepareInterfaceCues({ outcomesOnly: true });
        return;
      }
      const cue = interfaceInteraction(target, type);
      if (!cue) {
        if (operation) void prepareInterfaceCues({ outcomesOnly: true });
        return;
      }
      const before = globalThis.location.href;
      const destination =
        type === 'click' ? target.closest<HTMLAnchorElement>('a[href]')?.href : undefined;
      const id = ++sequence;
      const ready = prepareInterfaceCues();
      const playWhenReady = (armed: boolean) => {
        if (armed && id === sequence) playInterfaceSound(cue);
      };
      globalThis.clearTimeout(queued);
      // A new task runs after native and React handlers, even for a trusted click. Preparing audio
      // in the gesture keeps browsers with strict autoplay rules able to play an accepted cue.
      queued = globalThis.setTimeout(() => {
        if (!acceptedInterfaceInteraction(event, destination, before, globalThis.location.href))
          return;
        void ready.then(playWhenReady);
      }, 0);
    };
    const interactions = ['click', 'change', 'submit', 'drop'] as const;
    for (const event of interactions) document.addEventListener(event, play, true);
    return () => {
      for (const event of interactions) document.removeEventListener(event, play, true);
      sequence += 1;
      globalThis.clearTimeout(queued);
    };
  }, [audible, mode]);
  return null;
}
