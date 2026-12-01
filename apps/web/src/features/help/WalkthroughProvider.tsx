// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Own tutorial progress for this device.
 * Scope: Stable lesson IDs, versioned persistence, backwards and forwards navigation, skip and completion.
 * Does NOT belong: The walkthrough’s visible controls.
 */
import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';
import { readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';
import type { GuideId } from './articles';

interface Lesson {
  id: string;
  title: string;
  description: string;
  guide?: GuideId;
  article?: string;
}

export const LESSONS: readonly [Lesson, ...Lesson[]] = [
  {
    id: 'welcome',
    title: 'Welcome to TTSNative',
    description:
      'Take a short tour to learn how to turn your documents into audio on this computer.',
  },
  {
    id: 'library',
    title: 'Add a document',
    description:
      'Upload, drag in or paste a document. Choose its card in Library to open the reader.',
    guide: 'uploads',
    article: 'importing-documents',
  },
  {
    id: 'reader',
    title: 'Listen and follow along',
    description:
      'Press Play in an open document or choose a starting sentence. Follow the highlighted text as the narrator reads.',
    guide: 'playback',
    article: 'reading-and-listening',
  },
  {
    id: 'voices',
    title: 'Compare reading voices',
    description: 'Search by language or name and preview each voice with the same passage.',
    guide: 'voices',
    article: 'voices',
  },
  {
    id: 'studio',
    title: 'Make a voice in Voice Studio',
    description:
      'Create a matched voice or install the optional engine to clone a voice from a permitted recording.',
    guide: 'studio',
    article: 'voice-studio',
  },
  {
    id: 'casting',
    title: 'Assign character voices',
    description:
      'Open Voices & effects in a document to assign character voices. Add custom words in Settings to help recognize who speaks.',
    guide: 'dialogue',
    article: 'character-casting',
  },
  {
    id: 'pronunciation',
    title: 'Fix a difficult pronunciation',
    description:
      'Save a phonetic spelling in Settings or select a word in the reader to correct it.',
    guide: 'pronunciation',
    article: 'pronunciations',
  },
  {
    id: 'exports',
    title: 'Export an audiobook',
    description:
      'Export audio from the reader, then track the job and download the file from Exports.',
    guide: 'exports',
    article: 'audiobook-exports',
  },
];

const STORAGE_KEY = 'ttsnative.walkthrough';
const VERSION = 1;
type Status = 'active' | 'skipped' | 'completed';
interface Snapshot {
  version: number;
  lessonId: string;
  status: Status;
}

interface Progress {
  lesson: Lesson;
  index: number;
  started: boolean;
  status: Status;
}

const FIRST: Progress = { lesson: LESSONS[0], index: 0, started: false, status: 'active' };

function loadProgress(): Progress {
  const saved = readDeviceSetting(STORAGE_KEY) as Partial<Snapshot> | undefined;
  if (saved?.version !== VERSION) return FIRST;
  const index = LESSONS.findIndex(({ id }) => id === saved.lessonId);
  const lesson = LESSONS[index];
  if (!lesson) return FIRST;
  switch (saved.status) {
    case 'skipped':
    case 'completed':
    case 'active':
      return { lesson, index, started: true, status: saved.status };
    default:
      return FIRST;
  }
}

interface Walkthrough extends Progress {
  go(delta: number): void;
  skip(): void;
  finish(): void;
  restart(): void;
}

const WalkthroughContext = createContext<Walkthrough | null>(null);

export function WalkthroughProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [progress, setProgress] = useState(loadProgress);
  const actions = useMemo<Walkthrough>(() => {
    function save(next: Progress) {
      const snapshot: Snapshot = {
        version: VERSION,
        lessonId: next.lesson.id,
        status: next.status,
      };
      saveDeviceSetting(STORAGE_KEY, snapshot);
      setProgress({ ...next, started: true });
    }
    return {
      ...progress,
      go(delta) {
        const index = progress.index + delta;
        const lesson = LESSONS[index];
        if (lesson) save({ ...progress, lesson, index });
      },
      skip: () => save({ ...progress, status: 'skipped' }),
      finish: () => save({ ...progress, status: 'completed' }),
      restart: () => save(FIRST),
    };
  }, [progress]);
  return <WalkthroughContext.Provider value={actions}>{children}</WalkthroughContext.Provider>;
}

export function useWalkthrough() {
  const walkthrough = useContext(WalkthroughContext);
  if (!walkthrough) throw new Error('WalkthroughProvider is missing');
  return walkthrough;
}
