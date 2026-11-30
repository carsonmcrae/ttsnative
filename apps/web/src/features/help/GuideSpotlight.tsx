// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Spotlight a real control from an in-app help link.
 * Scope: Route validation, lazy target discovery, cleanup and returning to the same page.
 * Does NOT belong: Article content or tour state.
 */
import { Focus } from 'lucide-react';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { GUIDE_TARGETS, type GuideId, type GuideTarget } from './articles';
import './guide.css';

function findControl(parent: HTMLElement, target: GuideTarget) {
  return Array.from(parent.querySelectorAll<HTMLElement>(target.selector)).find(
    (element) =>
      (element.getAttribute('aria-label') ?? element.textContent.trim()) === target.label,
  );
}

function spotlight(target: GuideTarget) {
  const main = document.getElementById('main');
  if (!main) return;
  const parent: HTMLElement = main;
  let control: HTMLElement | undefined;
  const observer = new MutationObserver(mark);
  function mark() {
    control = findControl(parent, target);
    if (!control) return;
    observer.disconnect();
    control.setAttribute('data-help-highlight', 'true');
    control.scrollIntoView({ block: 'nearest' });
  }
  observer.observe(main, { childList: true, subtree: true, characterData: true });
  mark();
  return () => {
    observer.disconnect();
    control?.removeAttribute('data-help-highlight');
  };
}

function selectedTarget(id: string | null, route: string): GuideTarget | undefined {
  if (id === null || !Object.hasOwn(GUIDE_TARGETS, id)) return;
  const target = GUIDE_TARGETS[id as GuideId];
  if (target.route === route) return target;
}

export function GuideSpotlight() {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  const target = selectedTarget(params.get('guide'), pathname + hash);
  useEffect(() => (target ? spotlight(target) : undefined), [target]);
  if (!target) return null;
  function close() {
    params.delete('guide');
    void navigate({ pathname, search: params.toString(), hash }, { replace: true });
  }
  return (
    <section
      aria-label="In-app guide"
      className="mx-auto mt-4 flex w-[calc(100%-2rem)] max-w-5xl flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-accent-soft px-3 py-2 text-sm"
    >
      <p className="flex items-center gap-2">
        <Focus size={16} aria-hidden="true" /> Look for {target.label}
      </p>
      <Button size="sm" onClick={close}>
        Close guide
      </Button>
    </section>
  );
}
