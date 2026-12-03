// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Give enabled interface sounds to shared and native app controls.
 * Scope: Trusted click and change events, and keyboard activation of non-native menu items.
 * Does NOT belong: Editable text, focus changes, narration or asynchronous action results.
 */
import { useEffect } from 'react';
import { stopInterfaceCues, type InterfaceCue } from '@/lib/interfaceCueAudio';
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
  type: 'click' | 'change' | 'keydown',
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
  if (type === 'keydown') {
    return control.matches('[role^="menuitem"]:not(button, a)') ? 'menu' : undefined;
  }
  if (control.matches('[role="switch"], [role="checkbox"], [role="radio"], [aria-pressed]'))
    return 'toggle';
  if (control.matches('[role^="menuitem"], [aria-haspopup], [aria-expanded], summary'))
    return 'menu';
  if (control.matches('[aria-current="page"], [role="tab"][aria-selected="true"]')) return;
  const explicit = control.getAttribute('data-interface-sound');
  if (explicit && INTERACTION_CUES.has(explicit)) return explicit as InteractionCue;
  if (control.matches('a[href], [role="link"], [role="tab"]')) return 'navigation';
  return 'action';
}

export function InterfaceSoundEvents() {
  const { enabled, volume } = useInterfaceSoundSettings();
  const audible = enabled && volume > 0;
  useEffect(() => {
    if (!audible) return;
    const play = (event: Event, type: 'click' | 'change' | 'keydown') => {
      if (!event.isTrusted || event.defaultPrevented) return;
      const cue = interfaceInteraction(event.target, type);
      if (cue) playInterfaceSound(cue, true);
    };
    const click = (event: MouseEvent) => play(event, 'click');
    const change = (event: Event) => play(event, 'change');
    const keydown = (event: KeyboardEvent) => {
      if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) play(event, 'keydown');
    };
    document.addEventListener('click', click, true);
    document.addEventListener('change', change, true);
    document.addEventListener('keydown', keydown, true);
    return () => {
      document.removeEventListener('click', click, true);
      document.removeEventListener('change', change, true);
      document.removeEventListener('keydown', keydown, true);
      stopInterfaceCues();
    };
  }, [audible]);
  return null;
}
