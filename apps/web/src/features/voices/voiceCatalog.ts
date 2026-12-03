// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Filter and order the Voice Library using its published metadata.
 * Scope: Voice grades, engine labels, device-local favorites, filter defaults and catalog sorting.
 * Does NOT belong: Voice synthesis or grading voices in TTSNative.
 */
import type { VoiceInfo } from '@/api/types';
import { DESIGNER_ENGINE_ID, DESIGNER_ENGINE_LABEL } from '@/api/voiceDesignerQueries';
import { readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';

const GRADE_ORDER = [...'ABCDEF'].flatMap((letter) => ['+', '', '-'].map((sign) => letter + sign));
const PIPER_ENGINES = new Set(['piper', 'piper-ru']);
const ENGINE_LABELS = new Map([
  ['kokoro', 'Kokoro'],
  ['chatterbox', 'Chatterbox'],
  ['piper', 'Piper'],
  ['piper-ru', 'Piper Russian'],
  [DESIGNER_ENGINE_ID, DESIGNER_ENGINE_LABEL],
]);

const FAVORITES_KEY = 'ltts.voiceFavorites';
const EMPTY_FAVORITES: ReadonlySet<string> = new Set();

export function readVoiceFavorites(): Set<string> {
  const saved = readDeviceSetting(FAVORITES_KEY);
  return new Set(
    Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [],
  );
}

export function saveVoiceFavorites(favorites: ReadonlySet<string>): void {
  saveDeviceSetting(FAVORITES_KEY, [...favorites]);
}

export interface VoiceFilters {
  query: string;
  language: string;
  gender: string;
  source: string;
  engine: string;
  grade: string;
  availability: string;
  favorites: string;
}

export type VoiceSort = 'catalog' | 'grade' | 'name';

export const DEFAULT_VOICE_FILTERS: VoiceFilters = {
  query: '',
  language: 'all',
  gender: 'all',
  source: 'all',
  engine: 'all',
  grade: 'all',
  availability: 'all',
  favorites: 'all',
};

export function voiceEngineLabel(engine: string): string {
  return ENGINE_LABELS.get(engine) ?? engine;
}

export function voiceSource(voice: VoiceInfo): 'built-in' | 'custom' | 'optional' {
  if (voice.category === 'built-in' && PIPER_ENGINES.has(voice.engineId)) return 'optional';
  return voice.category;
}

export function voiceGrade(voice: VoiceInfo): string | null {
  return voice.qualityGrade?.trim().toUpperCase() || null;
}

function gradeRank(grade: string | null): number {
  if (grade === null) return GRADE_ORDER.length + 1;
  const position = GRADE_ORDER.indexOf(grade);
  return position === -1 ? GRADE_ORDER.length : position;
}

export function voiceGrades(voices: readonly VoiceInfo[]): string[] {
  const grades = voices.map(voiceGrade).filter((grade) => grade !== null);
  return [...new Set(grades)].sort((a, b) => gradeRank(a) - gradeRank(b));
}

function matchesSearch(voice: VoiceInfo, needle: string): boolean {
  return (
    !needle || `${voice.name} ${voice.language} ${voice.engineId}`.toLowerCase().includes(needle)
  );
}

export function filterVoices(
  voices: readonly VoiceInfo[],
  filters: VoiceFilters,
  favorites = EMPTY_FAVORITES,
): VoiceInfo[] {
  const needle = filters.query.trim().toLowerCase();
  const candidates =
    filters.favorites === 'all' ? voices : voices.filter((voice) => favorites.has(voice.id));
  return candidates.filter(
    (voice) =>
      matchesSearch(voice, needle) &&
      (filters.language === 'all' || voice.language === filters.language) &&
      (filters.gender === 'all' || voice.gender === filters.gender) &&
      (filters.source === 'all' || voiceSource(voice) === filters.source) &&
      (filters.engine === 'all' || voice.engineId === filters.engine) &&
      (filters.grade === 'all' || (voiceGrade(voice) ?? 'ungraded') === filters.grade) &&
      (filters.availability === 'all' ||
        (voice.available ? 'available' : 'unavailable') === filters.availability),
  );
}

export function sortVoices(voices: VoiceInfo[], sort: VoiceSort): VoiceInfo[] {
  if (sort === 'grade') {
    return voices.toSorted((a, b) => gradeRank(voiceGrade(a)) - gradeRank(voiceGrade(b)));
  }
  if (sort === 'name') return voices.toSorted((a, b) => a.name.localeCompare(b.name));
  return voices;
}
