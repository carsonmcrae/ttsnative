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
} from './InterfaceSoundEvents';

vi.mock('@/lib/interfaceCueAudio', () => ({
  prepareInterfaceCues: vi.fn<() => Promise<boolean>>().mockResolvedValue(true),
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
  vi.mocked(useInterfaceSoundSettings).mockReturnValue({ enabled: true, volume: 40 });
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
  const action = { target: button, isTrusted: true, defaultPrevented: false };
  const click = () => listener('click')(action as unknown as Event);

  listener('click')({ ...action, isTrusted: false } as unknown as Event);
  listener('change')({ ...action, target: input } as unknown as Event);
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
  listener('change')({ ...action, target: select } as unknown as Event);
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
  vi.mocked(useInterfaceSoundSettings).mockReturnValue({ enabled: true, volume: 0 });
  rerender(<InterfaceSoundEvents />);
  await act(async () => resume(true));
  expect(stopInterfaceCues).toHaveBeenCalledOnce();
  expect(playInterfaceSound).toHaveBeenCalledOnce();
  unmount();
});

it('clears audio on page hide and backgrounding, including previews while disabled', () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.mocked(useInterfaceSoundSettings).mockReturnValue({ enabled: false, volume: 40 });
  render(<InterfaceSoundEvents />);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(stopInterfaceCues).not.toHaveBeenCalled();
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(stopInterfaceCues).toHaveBeenCalledOnce();
  window.dispatchEvent(new Event('pagehide'));
  expect(stopInterfaceCues).toHaveBeenCalledTimes(2);
});
