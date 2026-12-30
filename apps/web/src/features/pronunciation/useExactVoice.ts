// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Which voice to hear exact sounds in.
 * Scope: The reading voice when it follows exact sounds, otherwise an available built-in voice that does
 *   (Kokoro before others), or none when no such voice is installed.
 * Does NOT belong: Playing the sounds (usePronunciationPreview).
 */
import { useEngines, useVoices } from '@/api/queries';
import type { VoiceInfo } from '@/api/types';

export function useExactVoice(readingVoiceId: string): VoiceInfo | undefined {
  const engines = useEngines().data ?? [];
  const voices = useVoices().data ?? [];
  const exact = new Set(engines.filter((engine) => engine.exactSounds).map((engine) => engine.id));
  const able = voices.filter((voice) => voice.available && exact.has(voice.engineId));
  return (
    able.find((voice) => voice.id === readingVoiceId) ??
    able.find((voice) => voice.engineId === 'kokoro') ??
    able[0]
  );
}
