// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Carry explicitly supported device preferences between TTSNative installations.
 * Scope: A small versioned JSON format, an allowlist, validation, and local restore.
 * Does NOT belong: Library data, credentials, pairing, chat, unsaved drafts, or arbitrary storage.
 */
import { DESKTOP_ZOOM_LEVELS } from '@/app/DesktopZoom';
import { isIntensity } from '@/features/sfx/preferences';
import { BACKGROUND_DESIGN_KEY, BACKGROUND_DESIGN_OPTIONS } from '@/lib/backgroundDesign';
import { DICTATION_INPUT_KEY } from '@/lib/deviceSettings';
import { INTERFACE_SOUND_MODES, INTERFACE_SOUNDS_KEY } from '@/lib/interfaceSounds';
import { readImportJson } from '@/lib/readImportJson';
import { READING_TEXT_KEY, READING_TEXT_OPTIONS } from '@/lib/readingText';
import { CUSTOM_THEME_ACCENTS, CUSTOM_THEME_BASES, THEME_CHOICES } from '@/lib/theme';
import { WRITING_APPEARANCE_KEY, WRITING_APPEARANCE_OPTIONS } from '@/lib/writingAppearance';

const FORMAT = 'ttsnative-device-preferences';
const VERSION = 1;
const MAX_STORED_VALUE_CHARS = 256 * 1024;
type Check = (value: unknown) => boolean;

export class PreferenceBackupValidationError extends Error {}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function choices(...values: readonly (string | number)[]): Check {
  const allowed: readonly unknown[] = values;
  return (value) => allowed.includes(value);
}

function range(min: number, max: number): Check {
  return (value) => typeof value === 'number' && value >= min && value <= max;
}

function fields(shape: Readonly<Record<string, Check>>): Check {
  return (value) => {
    if (!record(value)) return false;
    const entries = Object.entries(value);
    return (
      entries.length > 0 &&
      entries.every(([key, field]) => Object.hasOwn(shape, key) && shape[key]!(field))
    );
  };
}

function optionFields(options: Readonly<Record<string, Readonly<Record<string, string>>>>): Check {
  return fields(
    Object.fromEntries(
      Object.entries(options).map(([name, labels]) => [name, choices(...Object.keys(labels))]),
    ),
  );
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9_.:-]{1,160}$/iu.test(value);
}

const boolean: Check = (value) => typeof value === 'boolean';
const volume = range(0, 100);
const theme = choices(...THEME_CHOICES);
const contrast = choices('system', 'more');
const interfaceSoundModes = fields({ mode: choices(...INTERFACE_SOUND_MODES), volume });
const legacyInterfaceSounds = fields({ enabled: boolean, volume });

interface Rule {
  key: string;
  label: string;
  check: Check;
  plain?: true;
}

const rules = new Map<string, Rule>(
  Object.entries({
    theme: { key: 'ltts.theme', label: 'Theme', check: theme, plain: true },
    customTheme: {
      key: 'ltts.theme.custom',
      label: 'Custom theme',
      check: fields({
        base: choices(...CUSTOM_THEME_BASES),
        accent: choices(...CUSTOM_THEME_ACCENTS),
      }),
    },
    backgroundDesign: {
      key: BACKGROUND_DESIGN_KEY,
      label: 'Background design',
      check: optionFields(BACKGROUND_DESIGN_OPTIONS),
    },
    contrast: { key: 'ltts.contrast', label: 'Contrast', check: contrast, plain: true },
    readingText: {
      key: READING_TEXT_KEY,
      label: 'Reading text',
      check: optionFields(READING_TEXT_OPTIONS),
    },
    writingAppearance: {
      key: WRITING_APPEARANCE_KEY,
      label: 'Writing Desk appearance',
      check: optionFields(WRITING_APPEARANCE_OPTIONS),
    },
    readingControls: {
      key: 'ttsnative.reader.reading-settings-open',
      label: 'Reader settings panel',
      check: boolean,
    },
    narrationVolume: { key: 'ltts.narrationVolume', label: 'Narration volume', check: volume },
    interfaceSounds: {
      key: INTERFACE_SOUNDS_KEY,
      label: 'Interface sounds',
      check: (value) => interfaceSoundModes(value) || legacyInterfaceSounds(value),
    },
    music: {
      key: 'ltts.music',
      label: 'Background music',
      check: fields({ trackId: (value) => value === '' || identifier(value), volume }),
    },
    soundEffects: {
      key: 'ltts.sfx',
      label: 'Sound effects',
      check: fields({ volume, intensity: isIntensity }),
    },
    voiceFavorites: {
      key: 'ltts.voiceFavorites',
      label: 'Voice favorites',
      check: (value) => Array.isArray(value) && value.length <= 1024 && value.every(identifier),
    },
    librarySort: {
      key: 'ltts.librarySort',
      label: 'Library sort order',
      check: choices('recent', 'title', 'author', 'added', 'progress'),
      plain: true,
    },
    recordingCleanup: {
      key: 'ltts.cleanup',
      label: 'Recording cleanup',
      check: fields({
        noiseReduction: range(0, 1),
        lowCut: boolean,
        trebleDb: range(-9, 0),
        bassDb: range(0, 6),
      }),
    },
    dictationInput: {
      key: DICTATION_INPUT_KEY,
      label: 'Dictation microphone',
      check: (value) => typeof value === 'string' && value.length <= 160,
    },
    desktopZoom: {
      key: 'ttsnative.desktop.zoom',
      label: 'Desktop zoom',
      check: choices(...DESKTOP_ZOOM_LEVELS),
    },
    playerSize: { key: 'ttsnative.player.size', label: 'Player size', check: range(100, 145) },
    sidebar: { key: 'ttsnative.sidebar.collapsed', label: 'Sidebar', check: boolean },
    walkthrough: {
      key: 'ttsnative.walkthrough',
      label: 'Walkthrough progress',
      check: fields({
        version: choices(1),
        lessonId: choices(
          'welcome',
          'library',
          'reader',
          'voices',
          'studio',
          'casting',
          'pronunciation',
          'exports',
        ),
        status: choices('active', 'skipped', 'completed'),
      }),
    },
  } satisfies Record<string, Rule>),
);
const rulesByKey = new Map(Array.from(rules.values(), (rule) => [rule.key, rule]));

type DeviceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type PreferenceChange = Readonly<{
  key: string;
  label: string;
  before: string | null;
  after: string;
}>;

function decode(raw: string, rule: Rule): unknown {
  try {
    return rule.plain ? raw : (JSON.parse(raw) as unknown);
  } catch {
    return undefined;
  }
}

export function collectDevicePreferences(storage: DeviceStorage = localStorage) {
  const values = new Map<string, unknown>();
  let skipped = 0;
  for (const [name, rule] of rules) {
    const raw = storage.getItem(rule.key);
    if (raw === null) continue;
    const value = raw.length <= MAX_STORED_VALUE_CHARS ? decode(raw, rule) : undefined;
    if (rule.check(value)) values.set(name, value);
    else skipped++;
  }
  return {
    count: values.size,
    skipped,
    text:
      JSON.stringify(
        { format: FORMAT, version: VERSION, preferences: Object.fromEntries(values) },
        null,
        2,
      ) + '\n',
  };
}

async function readBackup(file: Blob): Promise<Record<string, unknown>> {
  // A valid backup can encode allowed values using six-character JSON escape sequences.
  const unreadable = 'This device preferences file could not be read.';
  const value = await readImportJson(file, 6 * MAX_STORED_VALUE_CHARS, {
    unreadable,
    tooComplex:
      'This file contains more settings data than TTSNative supports. Choose a device preferences backup exported from Settings.',
  }).catch((error: unknown) => {
    throw new PreferenceBackupValidationError(error instanceof Error ? error.message : unreadable);
  });
  if (
    !record(value) ||
    value.format !== FORMAT ||
    value.version !== VERSION ||
    !record(value.preferences) ||
    Object.keys(value).length !== 3
  )
    throw new PreferenceBackupValidationError(
      'Choose a version 1 TTSNative device preferences backup.',
    );
  return value.preferences;
}

export async function previewDevicePreferences(file: Blob, storage: DeviceStorage = localStorage) {
  const values = await readBackup(file);
  const changes: PreferenceChange[] = [];
  for (const [name, value] of Object.entries(values)) {
    const rule = rules.get(name);
    if (!rule?.check(value))
      throw new PreferenceBackupValidationError(
        'This file contains an unsupported device preference or value.',
      );
    const before = storage.getItem(rule.key);
    const after = rule.plain ? String(value) : JSON.stringify(value);
    if (before !== after) changes.push({ key: rule.key, label: rule.label, before, after });
  }
  return changes;
}

function undo(storage: DeviceStorage, change: PreferenceChange) {
  try {
    if (change.before === null) storage.removeItem(change.key);
    else storage.setItem(change.key, change.before);
    return true;
  } catch {
    return false;
  }
}

export function restoreDevicePreferences(
  changes: readonly PreferenceChange[],
  storage: DeviceStorage = localStorage,
) {
  for (const { key, after } of changes) {
    const rule = rulesByKey.get(key);
    if (!rule || after.length > MAX_STORED_VALUE_CHARS || !rule.check(decode(after, rule)))
      throw new PreferenceBackupValidationError(
        'The device preferences preview is invalid. Choose the backup again.',
      );
  }
  if (changes.some(({ key, before }) => storage.getItem(key) !== before))
    throw new PreferenceBackupValidationError(
      'Device preferences changed after the preview. Choose the backup again.',
    );
  const applied: PreferenceChange[] = [];
  try {
    for (const change of changes) {
      storage.setItem(change.key, change.after);
      applied.push(change);
    }
  } catch {
    const reset = applied.toReversed().map((change) => undo(storage, change));
    throw new Error(
      reset.every(Boolean)
        ? 'Browser storage could not save the restore. Your preferences are unchanged.'
        : 'Browser storage interrupted the restore. Some device preferences may have changed.',
    );
  }
}
