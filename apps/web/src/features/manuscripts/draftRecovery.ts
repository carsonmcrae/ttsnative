// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Retain the browser editor's unsaved text across an unexpected shutdown.
 * Scope: A separate bounded buffer per editing window, cleared after a durable save.
 * Does NOT belong: Persisting saved revisions or automatically replaying another editor's changes.
 */
import {
  CHAPTER_LIMIT,
  CHAPTER_TEXT_LIMIT,
  TITLE_LIMIT,
  type ManuscriptWrite,
} from './manuscriptData';

export type RecoveredDraft = {
  key: string;
  updated: number;
  draft: ManuscriptWrite;
  protectPrevious?: boolean;
};
const MAX_BUFFER_LENGTH = 4_500_000;
const prefix = (id: string) => `ttsnative:draft:${id}:`;

function isDraft(value: unknown): value is ManuscriptWrite {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as Partial<ManuscriptWrite>;
  return (
    typeof draft.revision === 'number' &&
    Number.isSafeInteger(draft.revision) &&
    draft.revision > 0 &&
    typeof draft.title === 'string' &&
    draft.title.length <= TITLE_LIMIT &&
    typeof draft.author === 'string' &&
    draft.author.length <= TITLE_LIMIT &&
    Array.isArray(draft.chapters) &&
    draft.chapters.length > 0 &&
    draft.chapters.length <= CHAPTER_LIMIT &&
    draft.chapters.every((chapter: unknown) =>
      Boolean(
        chapter &&
        typeof chapter === 'object' &&
        'id' in chapter &&
        typeof chapter.id === 'string' &&
        /^[a-f0-9]{32}$/u.test(chapter.id) &&
        'title' in chapter &&
        typeof chapter.title === 'string' &&
        chapter.title.length <= TITLE_LIMIT &&
        'text' in chapter &&
        typeof chapter.text === 'string' &&
        chapter.text.length <= CHAPTER_TEXT_LIMIT,
      ),
    )
  );
}

export function recoveryKey(id: string) {
  return prefix(id) + crypto.randomUUID();
}

export function newestRecovery(id: string): RecoveredDraft | null {
  try {
    const candidates: RecoveredDraft[] = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix(id))) continue;
      const raw = localStorage.getItem(key);
      if (!raw || raw.length > MAX_BUFFER_LENGTH) continue;
      try {
        const { updated, draft, protectPrevious } = JSON.parse(raw) as Partial<RecoveredDraft>;
        if (typeof updated === 'number' && Number.isFinite(updated) && isDraft(draft)) {
          candidates.push({
            key,
            updated,
            draft,
            ...(protectPrevious === true && { protectPrevious }),
          });
        }
      } catch {
        // Ignore a damaged recovery entry without touching the other editing windows.
      }
    }
    return candidates.toSorted((a, b) => b.updated - a.updated)[0] ?? null;
  } catch {
    return null;
  }
}

export function keepRecovery(key: string, draft: ManuscriptWrite, protectPrevious = false) {
  try {
    const raw = JSON.stringify({
      updated: Date.now(),
      draft,
      ...(protectPrevious && { protectPrevious }),
    });
    if (raw.length > MAX_BUFFER_LENGTH) return false;
    localStorage.setItem(key, raw);
    return true;
  } catch {
    return false;
  }
}

export function clearRecovery(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Browser storage can be disabled. Saved revisions live on the server.
  }
}
