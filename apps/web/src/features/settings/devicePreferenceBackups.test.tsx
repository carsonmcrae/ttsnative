// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Protect device preferences during a browser-only backup and restore.
 * Scope: Allowlisted values, file validation, preview, confirmation and failure recovery.
 * Does NOT belong: Portable library archives or live Windows browser profile migration.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { DICTATION_INPUT_KEY } from '@/lib/deviceSettings';
import { decodeInterfaceSoundSettings, INTERFACE_SOUNDS_KEY } from '@/lib/interfaceSounds';
import { DevicePreferenceBackups } from './DevicePreferenceBackups';
import {
  collectDevicePreferences,
  previewDevicePreferences,
  restoreDevicePreferences,
} from './devicePreferenceBackup';

const FORMAT = 'ttsnative-device-preferences';
function contents(preferences: Record<string, unknown>) {
  return JSON.stringify({ format: FORMAT, version: 1, preferences });
}

function file(preferences: Record<string, unknown>) {
  return new File([contents(preferences)], 'device-preferences.json', { type: 'application/json' });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('collects only supported preference values and retains the storage encoding on restore', async () => {
  const settings = {
    theme: ['ltts.theme', 'custom'],
    customTheme: ['ltts.theme.custom', { base: 'forest-green', accent: 'teal' }],
    backgroundDesign: [
      'ltts.backgroundDesign',
      { design: 'linen', intensity: 'subtle', spacing: 'wide' },
    ],
    contrast: ['ltts.contrast', 'more'],
    readingText: [
      'ltts.readingText',
      {
        size: 'xlarge',
        spacing: 'relaxed',
        highlight: 'sentence',
        typeface: 'sans',
        letters: 'wide',
        alignment: 'justify',
        column: 'narrow',
        indent: 'first-line',
      },
    ],
    writingAppearance: ['ltts.writingAppearance', { canvas: 'plain', width: 'standard' }],
    readingControls: ['ttsnative.reader.reading-settings-open', true],
    narrationVolume: ['ltts.narrationVolume', 36],
    interfaceSounds: [INTERFACE_SOUNDS_KEY, { mode: 'minimal', volume: 27 }],
    music: ['ltts.music', { volume: 17, trackId: 'imported:ambient-1' }],
    soundEffects: ['ltts.sfx', { volume: 52, intensity: 'minimal' }],
    voiceFavorites: ['ltts.voiceFavorites', ['kokoro:af_heart', 'custom:local-voice']],
    librarySort: ['ltts.librarySort', 'author'],
    recordingCleanup: [
      'ltts.cleanup',
      { noiseReduction: 0.4, lowCut: true, trebleDb: -5, bassDb: 2 },
    ],
    dictationInput: [DICTATION_INPUT_KEY, 'device+hash/1='],
    desktopZoom: ['ttsnative.desktop.zoom', 125],
    playerSize: ['ttsnative.player.size', 120],
    sidebar: ['ttsnative.sidebar.collapsed', false],
    walkthrough: ['ttsnative.walkthrough', { version: 1, status: 'skipped', lessonId: 'reader' }],
  } as const;
  const injected = [
    'ltts.audiobookshelf.token',
    'ttsnative:draft:example',
    'ttsnative.lastSeenVersion',
  ];
  injected.forEach((key) => localStorage.setItem(key, 'private'));
  const expected = Object.entries(settings).map(([name, [key, value]]) => {
    const encoded =
      name !== 'dictationInput' && typeof value === 'string' ? value : JSON.stringify(value);
    localStorage.setItem(key, encoded);
    return { name, key, value, encoded };
  });
  const reads = vi.spyOn(Storage.prototype, 'getItem');
  const backup = collectDevicePreferences();
  expect(backup).toMatchObject({ count: 19, skipped: 0 });
  expect(reads.mock.calls.map(([key]) => key)).toEqual(expected.map(({ key }) => key));
  expect(JSON.parse(backup.text)).toEqual({
    format: FORMAT,
    version: 1,
    preferences: Object.fromEntries(expected.map(({ name, value }) => [name, value])),
  });
  expected.forEach(({ key }) => localStorage.removeItem(key));
  const changes = await previewDevicePreferences(new Blob([backup.text]));
  restoreDevicePreferences(changes);
  expect(expected.map(({ key }) => localStorage.getItem(key))).toEqual(
    expected.map(({ encoded }) => encoded),
  );
  expect(injected.map((key) => localStorage.getItem(key))).toEqual([
    'private',
    'private',
    'private',
  ]);
});

it('moves the track and volume without transferring or overwriting a device’s music opt-in', async () => {
  const track = JSON.stringify({ trackId: 'rain', volume: 12 });
  localStorage.setItem('ltts.music', track);
  localStorage.setItem('ltts.musicEnabled', 'true');
  const backup = collectDevicePreferences();
  expect(backup.text).not.toContain('musicEnabled');
  localStorage.clear();
  const source = new Blob([backup.text]);
  restoreDevicePreferences(await previewDevicePreferences(source));
  expect(localStorage.getItem('ltts.music')).toBe(track);
  expect(localStorage.getItem('ltts.musicEnabled')).toBeNull();
  localStorage.setItem('ltts.musicEnabled', 'true');
  restoreDevicePreferences(await previewDevicePreferences(file({ music: { volume: 22 } })));
  expect(localStorage.getItem('ltts.musicEnabled')).toBe('true');
});

it.each([
  [true, 'full'],
  [false, 'off'],
])('restores the earlier interface sounds setting %s', async (enabled, mode) => {
  const changes = await previewDevicePreferences(
    file({ interfaceSounds: { enabled, volume: 17 } }),
  );
  restoreDevicePreferences(changes);
  expect(
    decodeInterfaceSoundSettings(JSON.parse(localStorage.getItem(INTERFACE_SOUNDS_KEY)!)),
  ).toEqual({ mode, volume: 17 });
});

it.each([
  ['malformed JSON', '{', 'could not be read'],
  ['wrong format', '{"format":"library","version":1,"preferences":{}}', 'version 1'],
  ['wrong version', JSON.stringify({ format: FORMAT, version: 2, preferences: {} }), 'version 1'],
  ['root array', '[]', 'version 1'],
  [
    'unknown root field',
    JSON.stringify({ format: FORMAT, version: 1, preferences: {}, token: 'private' }),
    'version 1',
  ],
  [
    'non-object preferences',
    JSON.stringify({ format: FORMAT, version: 1, preferences: [] }),
    'version 1',
  ],
  ['unknown key', contents({ 'ttsnative:draft:example': 'private' }), 'unsupported'],
  [
    'prototype key',
    `{"format":"${FORMAT}","version":1,"preferences":{"__proto__":{"theme":"dark"}}}`,
    'unsupported',
  ],
  ['nested unknown property', contents({ music: { volume: 55, token: 'private' } }), 'unsupported'],
  ['music opt-in', contents({ musicEnabled: true }), 'unsupported'],
  ['nested music opt-in', contents({ music: { enabled: true } }), 'unsupported'],
  ['nested invalid data', contents({ readingText: { size: 'unknown' } }), 'unsupported'],
  ['invalid interface volume', contents({ interfaceSounds: { volume: -5 } }), 'unsupported'],
  ['unknown custom theme accent', contents({ customTheme: { accent: '#ffffff' } }), 'unsupported'],
  ['empty preference object', contents({ recordingCleanup: {} }), 'unsupported'],
  ['scalar volume string', contents({ narrationVolume: '30' }), 'unsupported'],
  ['out of range volume', contents({ narrationVolume: 102 }), 'unsupported'],
  ['unsupported zoom level', contents({ desktopZoom: 86 }), 'unsupported'],
  ['invalid object type', contents({ music: null }), 'unsupported'],
  ['invalid track', contents({ music: { trackId: '../recording.wav' } }), 'unsupported'],
  ['invalid voice ID', contents({ voiceFavorites: ['custom:voice with spaces'] }), 'unsupported'],
  ['non-string microphone', contents({ dictationInput: 2 }), 'unsupported'],
  ['oversize microphone identifier', contents({ dictationInput: 'x'.repeat(161) }), 'unsupported'],
  [
    'too many favorites',
    contents({ voiceFavorites: Array.from({ length: 1025 }, () => 'kokoro:test') }),
    'unsupported',
  ],
])('refuses %s without applying any preferences', async (_, text, message) => {
  const writes = vi.spyOn(Storage.prototype, 'setItem');
  await expect(previewDevicePreferences(new Blob([text]))).rejects.toThrow(message);
  expect(writes).not.toHaveBeenCalled();
});

it('reports an unreadable backup when the file adapter throws a raw failure', async () => {
  const backup = new Blob(['{}']);
  vi.spyOn(backup, 'slice').mockImplementation(() => {
    throw 'Private adapter details';
  });
  await expect(previewDevicePreferences(backup)).rejects.toThrow(
    'This device preferences file could not be read.',
  );
});

it('recognizes legacy partial preferences and refuses to write a stale or untrusted preview', async () => {
  localStorage.setItem('ltts.theme', 'light');
  const changes = await previewDevicePreferences(
    file({ theme: 'dark', readingText: { size: 'large' }, music: { trackId: '' } }),
  );
  const untrusted = { ...changes[0]!, key: 'ttsnative:draft:example' };
  const reads = vi.spyOn(Storage.prototype, 'getItem');
  expect(() => restoreDevicePreferences([untrusted])).toThrow('preview is invalid');
  expect(reads).not.toHaveBeenCalled();
  expect(() => restoreDevicePreferences([{ ...changes[0]!, after: 'invented' }])).toThrow(
    'preview is invalid',
  );
  expect(() =>
    restoreDevicePreferences([{ ...changes[0]!, after: 'x'.repeat(256 * 1024 + 1) }]),
  ).toThrow('preview is invalid');
  localStorage.setItem('ltts.theme', 'system');
  expect(() => restoreDevicePreferences(changes)).toThrow('changed after the preview');
  expect(localStorage.getItem('ltts.readingText')).toBeNull();
  expect(localStorage.getItem('ltts.music')).toBeNull();
});

it.each([false, true])(
  'rolls back writes if storage fails and reports rollback failure %s',
  async (rollbackFails) => {
    localStorage.setItem('ltts.theme', 'light');
    const changes = await previewDevicePreferences(
      file({ theme: 'dark', contrast: 'more', librarySort: 'title' }),
    );
    const save = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, raw) {
      if (key === 'ltts.librarySort' || (rollbackFails && key === 'ltts.theme' && raw === 'light'))
        throw new DOMException('Storage unavailable', 'QuotaExceededError');
      save.call(this, key, raw);
    });
    expect(() => restoreDevicePreferences(changes)).toThrow(
      rollbackFails ? 'Some device preferences may have changed' : 'Your preferences are unchanged',
    );
    expect(localStorage.getItem('ltts.theme')).toBe(rollbackFails ? 'dark' : 'light');
    expect(localStorage.getItem('ltts.contrast')).toBeNull();
    expect(localStorage.getItem('ltts.librarySort')).toBeNull();
  },
);

it('previews add and replace, honors Cancel, and restores only after confirmation', async () => {
  const user = userEvent.setup();
  localStorage.setItem('ltts.theme', 'light');
  localStorage.setItem('ltts.librarySort', 'recent');
  render(<DevicePreferenceBackups />);
  const picker = screen.getByLabelText('Choose preferences JSON');
  fireEvent.change(picker, { target: { files: [] } });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const incoming = file({ theme: 'dark', desktopZoom: 150, librarySort: 'recent' });
  Object.defineProperty(incoming, 'size', { value: 300 * 1024 });
  await user.upload(picker, incoming);
  const modal = () => screen.findByRole('dialog', { name: 'Restore device preferences?' });
  const first = within(await modal());
  expect(first.getByText('Large file')).toBeVisible();
  expect(first.getByText('Theme').parentElement).toHaveTextContent('Replace');
  expect(first.getByText('Desktop zoom').parentElement).toHaveTextContent('Add');
  expect(first.queryByText('Library sort order')).not.toBeInTheDocument();
  expect(localStorage.getItem('ltts.theme')).toBe('light');
  await user.click(first.getByRole('button', { name: 'Cancel' }));
  expect(localStorage.getItem('ttsnative.desktop.zoom')).toBeNull();
  await user.upload(picker, incoming);
  await user.click(within(await modal()).getByRole('button', { name: 'Restore preferences' }));
  expect(localStorage.getItem('ltts.theme')).toBe('dark');
  expect(localStorage.getItem('ttsnative.desktop.zoom')).toBe('150');
  expect(screen.getByText(/Reload this browser tab or restart/)).toBeVisible();
  await user.upload(picker, incoming);
  expect(
    await screen.findByText('The device preferences in this file already match.'),
  ).toBeVisible();
});

it('reports storage errors in each direction and permits another attempt', async () => {
  const user = userEvent.setup();
  render(<DevicePreferenceBackups />);
  const download = screen.getByRole('button', { name: 'Download device preferences' });
  const picker = screen.getByLabelText('Choose preferences JSON');
  const inaccessible = vi.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => {
    throw new Error('Browser storage is unavailable.');
  });
  await user.click(download);
  expect(screen.getByRole('alert')).toHaveTextContent('Browser storage is unavailable.');
  expect(screen.getByRole('link', { name: 'Report on GitHub' })).toBeVisible();
  inaccessible.mockRestore();
  await user.upload(picker, file({ theme: 11 }));
  expect(await screen.findByRole('alert')).toHaveTextContent('unsupported device preference');
  expect(screen.queryByRole('link', { name: 'Report on GitHub' })).not.toBeInTheDocument();
  await user.upload(picker, file({ theme: 'dark' }));
  const modal = within(await screen.findByRole('dialog', { name: 'Restore device preferences?' }));
  localStorage.setItem('ltts.theme', 'light');
  await user.click(modal.getByRole('button', { name: 'Restore preferences' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Device preferences changed');
  expect(screen.queryByRole('link', { name: 'Report on GitHub' })).not.toBeInTheDocument();
  expect(localStorage.getItem('ltts.theme')).toBe('light');
});

it('downloads JSON, skips unreadable saved data, and releases the object URL', () => {
  vi.useFakeTimers();
  const create = vi.fn(() => 'blob:preferences');
  const revoke = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL = create;
      static override revokeObjectURL = revoke;
    },
  );
  const sent: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    sent.push(this.download);
  });
  render(<DevicePreferenceBackups />);
  const button = screen.getByRole('button', { name: 'Download device preferences' });
  fireEvent.click(button);
  expect(screen.getByText('There are no saved device preferences yet.')).toBeVisible();
  localStorage.setItem('ltts.music', '{invalid');
  localStorage.setItem('ltts.cleanup', 'x'.repeat(256 * 1024 + 1));
  fireEvent.click(button);
  expect(screen.getByText('There are no readable device preferences to download.')).toBeVisible();
  localStorage.setItem('ltts.theme', 'dark');
  fireEvent.click(button);
  expect(screen.getByText('Download started. Unreadable preferences were skipped.')).toBeVisible();
  localStorage.removeItem('ltts.music');
  localStorage.removeItem('ltts.cleanup');
  fireEvent.click(button);
  expect(screen.getByText('Download started.')).toBeVisible();
  expect(sent).toEqual(['ttsnative-device-preferences.json', 'ttsnative-device-preferences.json']);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ type: 'application/json' }));
  act(() => vi.runOnlyPendingTimers());
  expect(revoke.mock.calls).toEqual([['blob:preferences'], ['blob:preferences']]);
});
