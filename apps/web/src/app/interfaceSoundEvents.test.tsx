// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify semantic mappings and excluded controls for interface sounds.
 * Scope: Rendered buttons plus native and ARIA controls using the same event classifier as the app.
 * Does NOT belong: Browser autoplay or waveform synthesis.
 */
import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Button, IconButton } from '@/components/ui/Button';
import { prepareInterfaceCues, stopInterfaceCues } from '@/lib/interfaceCueAudio';
import { playInterfaceSound, useInterfaceSoundSettings } from '@/lib/interfaceSounds';
import {
  acceptedInterfaceInteraction,
  InterfaceSoundEvents,
  interfaceInteraction,
  isOutcomeGesture,
} from './InterfaceSoundEvents';

vi.mock('@/lib/interfaceCueAudio', () => ({
  prepareInterfaceCues: vi.fn<() => Promise<boolean>>().mockResolvedValue(true),
  setInterfaceCueVolume: vi.fn(),
  stopInterfaceCues: vi.fn(),
}));
vi.mock('@/lib/interfaceSounds', () => ({
  playInterfaceSound: vi.fn(),
  useInterfaceSoundSettings: vi.fn(),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('classifies shared controls by meaning, including nested content', () => {
  render(
    <>
      <Button>Continue</Button>
      <Button variant="primary">
        <span>Save</span>
      </Button>
      <IconButton label="Close" icon={<span aria-hidden="true">×</span>} />
      <Button variant="danger">Delete</Button>
      <Button data-interface-sound="play">Play</Button>
      <Button data-interface-sound="pause">Pause</Button>
      <Button aria-pressed="true">Bookmark</Button>
      <Button aria-expanded="false">Options</Button>
      <a href="/library">Library</a>
    </>,
  );
  for (const [label, cue] of [
    ['Continue', 'action'],
    ['Save', 'primary'],
    ['Close', 'quiet'],
    ['Delete', 'caution'],
    ['Play', 'play'],
    ['Pause', 'pause'],
    ['Bookmark', 'toggle'],
    ['Options', 'menu'],
    ['Library', 'navigation'],
  ] as const) {
    const control = screen.getByRole(label === 'Library' ? 'link' : 'button', { name: label });
    expect(interfaceInteraction(control.firstElementChild ?? control, 'click')).toBe(cue);
  }
});

it('handles selection changes and skips disabled, current, editing and silent controls', () => {
  render(
    <>
      <select aria-label="Sort">
        <option>Title</option>
      </select>
      <input type="checkbox" aria-label="Select file" />
      <input aria-label="Search" />
      <a href="/library" aria-current="page">
        Library
      </a>
      <Button role="tab" aria-selected="true">
        Current tab
      </Button>
      <Button disabled>Save</Button>
      <Button aria-disabled="true">Locked</Button>
      <div data-interface-sound="off">
        <Button>Preview</Button>
      </div>
    </>,
  );
  expect(interfaceInteraction(screen.getByRole('combobox'), 'change')).toBe('toggle');
  expect(interfaceInteraction(screen.getByRole('checkbox'), 'change')).toBe('toggle');
  expect(interfaceInteraction(screen.getByRole('checkbox'), 'click')).toBeUndefined();
  expect(interfaceInteraction(screen.getByRole('textbox'), 'change')).toBeUndefined();
  expect(interfaceInteraction(screen.getByRole('link'), 'click')).toBeUndefined();
  expect(interfaceInteraction(screen.getByRole('tab'), 'click')).toBe('navigation');
  for (const name of ['Save', 'Locked', 'Preview']) {
    expect(interfaceInteraction(screen.getByRole('button', { name }), 'click')).toBeUndefined();
  }
  const item = document.createElement('div');
  item.setAttribute('role', 'menuitem');
  expect(interfaceInteraction(item, 'click')).toBe('menu');
  expect(interfaceInteraction(document, 'click')).toBeUndefined();
});

it('rejects prevented events except when an intended app navigation actually committed', () => {
  const library = 'http://localhost/library';
  const settings = 'http://localhost/settings';
  const help = 'http://localhost/help';
  const canceled = new Event('click', { cancelable: true });
  canceled.preventDefault();
  expect(acceptedInterfaceInteraction(canceled, undefined, library, library)).toBe(false);
  expect(acceptedInterfaceInteraction(canceled, settings, library, library)).toBe(false);
  expect(acceptedInterfaceInteraction(canceled, settings, library, help)).toBe(false);
  expect(acceptedInterfaceInteraction(canceled, settings, settings, settings)).toBe(false);
  expect(acceptedInterfaceInteraction(canceled, settings, library, settings)).toBe(true);
  expect(acceptedInterfaceInteraction(new Event('click'), undefined, library, library)).toBe(true);
});

it('arms on a trusted action but waits for handlers and plays only the newest accepted cue', async () => {
  vi.useFakeTimers();
  vi.mocked(useInterfaceSoundSettings).mockReturnValue({ mode: 'full', volume: 40 });
  const listen = vi.spyOn(document, 'addEventListener');
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const { rerender, unmount } = render(<InterfaceSoundEvents />);
  const listener = (type: 'click' | 'change') =>
    listen.mock.calls.find(
      ([name, , capture]) => name === type && capture === true,
    )?.[1] as EventListener;
  const button = document.createElement('button');
  const input = document.createElement('input');
  const select = document.createElement('select');
  const action = { type: 'click', target: button, isTrusted: true, defaultPrevented: false };
  const click = () => listener('click')(action as unknown as Event);

  listener('click')({ ...action, isTrusted: false } as unknown as Event);
  listener('click')({ ...action, target: document } as unknown as Event);
  listener('change')({ ...action, type: 'change', target: input } as unknown as Event);
  hidden.mockReturnValue(true);
  click();
  hidden.mockReturnValue(false);
  expect(prepareInterfaceCues).not.toHaveBeenCalled();
  click();
  action.defaultPrevented = true;
  await act(() => vi.runOnlyPendingTimersAsync());
  expect(prepareInterfaceCues).toHaveBeenCalledOnce();
  expect(playInterfaceSound).not.toHaveBeenCalled();

  action.defaultPrevented = false;
  click();
  listener('change')({ ...action, type: 'change', target: select } as unknown as Event);
  await act(() => vi.runOnlyPendingTimersAsync());
  expect(playInterfaceSound).toHaveBeenCalledExactlyOnceWith('toggle');

  let resume!: (armed: boolean) => void;
  vi.mocked(prepareInterfaceCues).mockReturnValueOnce(
    new Promise((resolve) => {
      resume = resolve;
    }),
  );
  click();
  await act(() => vi.runOnlyPendingTimersAsync());
  vi.mocked(useInterfaceSoundSettings).mockReturnValue({ mode: 'full', volume: 0 });
  rerender(<InterfaceSoundEvents />);
  await act(async () => resume(true));
  expect(stopInterfaceCues).toHaveBeenCalledOnce();
  expect(playInterfaceSound).toHaveBeenCalledOnce();
  unmount();
});

it('arms Full for a real file selection without playing a control cue', () => {
  vi.mocked(useInterfaceSoundSettings).mockReturnValue({ mode: 'full', volume: 40 });
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const listen = vi.spyOn(document, 'addEventListener');
  render(<InterfaceSoundEvents />);
  const change = listen.mock.calls.find(
    ([name, , capture]) => name === 'change' && capture,
  )?.[1] as EventListener;
  const input = document.createElement('input');
  input.type = 'file';
  Object.defineProperty(input, 'files', { value: [new File(['text'], 'text.txt')] });
  change({ type: 'change', target: input, isTrusted: true } as unknown as Event);
  expect(prepareInterfaceCues).toHaveBeenCalledExactlyOnceWith({ outcomesOnly: true });
  expect(playInterfaceSound).not.toHaveBeenCalled();
});

it('clears audio on page hide and backgrounding, including previews while disabled', () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.mocked(useInterfaceSoundSettings).mockReturnValue({ mode: 'off', volume: 40 });
  render(<InterfaceSoundEvents />);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(stopInterfaceCues).not.toHaveBeenCalled();
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(stopInterfaceCues).toHaveBeenCalledOnce();
  window.dispatchEvent(new Event('pagehide'));
  expect(stopInterfaceCues).toHaveBeenCalledTimes(2);
});

it('arms only operation gestures in Minimal and never requests a control cue', () => {
  vi.mocked(useInterfaceSoundSettings).mockReturnValue({ mode: 'minimal', volume: 40 });
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const listen = vi.spyOn(document, 'addEventListener');
  render(
    <>
      <InterfaceSoundEvents />
      <a href="/library">Library</a>
      <Button aria-expanded="false">Menu</Button>
      <Button variant="primary" data-interface-sound="play">
        Play
      </Button>
      <Button variant="primary">Save</Button>
      <Button variant="danger" disabled>
        Busy
      </Button>
      <Button data-interface-outcome="">Remove bookmark</Button>
    </>,
  );
  const onClick = listen.mock.calls.find(
    ([name, , capture]) => name === 'click' && capture,
  )?.[1] as EventListener;
  const dispatch = (target: Element) =>
    onClick({
      type: 'click',
      target,
      isTrusted: true,
      defaultPrevented: false,
    } as unknown as Event);
  dispatch(screen.getByRole('link'));
  for (const name of ['Menu', 'Play', 'Busy']) dispatch(screen.getByRole('button', { name }));
  expect(prepareInterfaceCues).not.toHaveBeenCalled();
  for (const name of ['Save', 'Remove bookmark']) dispatch(screen.getByRole('button', { name }));
  expect(prepareInterfaceCues).toHaveBeenCalledTimes(2);
  expect(prepareInterfaceCues).toHaveBeenCalledWith({ outcomesOnly: true });
  expect(playInterfaceSound).not.toHaveBeenCalled();
});

it('recognizes file and submit gestures without treating ordinary form fields as operations', () => {
  const form = document.createElement('form');
  const input = document.createElement('input');
  const dropZone = document.createElement('div');
  dropZone.setAttribute('data-interface-file-drop', '');
  const transfer = { files: [new File(['text'], 'text.txt')] };
  const gesture = (type: string, target: EventTarget, extras = {}) =>
    isOutcomeGesture({ type, target, ...extras } as unknown as Event);
  expect(gesture('submit', form)).toBe(true);
  expect(gesture('submit', input)).toBe(false);
  expect(gesture('change', input)).toBe(false);
  input.type = 'file';
  expect(gesture('change', input)).toBe(false);
  Object.defineProperty(input, 'files', { value: transfer.files });
  expect(gesture('change', input)).toBe(true);
  expect(gesture('drop', dropZone, { dataTransfer: transfer })).toBe(true);
  expect(gesture('drop', dropZone)).toBe(false);
  expect(gesture('drop', document.createElement('div'), { dataTransfer: transfer })).toBe(false);
  expect(gesture('click', document)).toBe(false);
});
