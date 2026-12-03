// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify semantic mappings and excluded controls for interface sounds.
 * Scope: Rendered buttons plus native and ARIA controls using the same event classifier as the app.
 * Does NOT belong: Browser autoplay or waveform synthesis.
 */
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Button, IconButton } from '@/components/ui/Button';
import { interfaceInteraction } from './InterfaceSoundEvents';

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
  expect(interfaceInteraction(screen.getByRole('tab'), 'click')).toBeUndefined();
  for (const name of ['Save', 'Locked', 'Preview']) {
    expect(interfaceInteraction(screen.getByRole('button', { name }), 'click')).toBeUndefined();
  }
  const item = document.createElement('div');
  item.setAttribute('role', 'menuitem');
  expect(interfaceInteraction(item, 'keydown')).toBe('menu');
  expect(interfaceInteraction(item, 'click')).toBe('menu');
  expect(
    interfaceInteraction(screen.getByRole('button', { name: 'Save' }), 'keydown'),
  ).toBeUndefined();
  expect(interfaceInteraction(document, 'click')).toBeUndefined();
});
