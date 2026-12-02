// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Let an explicit assistant action insert text into the active chapter.
 * Scope: The mounted editable chapter’s identity and an append operation on its local draft.
 * Does NOT belong: Sending chapter text to a model, executing a reply, or saving the manuscript.
 */
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useContext,
  useLayoutEffect,
  useState,
} from 'react';
import { CHAPTER_TEXT_LIMIT, type ManuscriptChapter, type ManuscriptWrite } from './manuscriptData';

interface InsertionTarget {
  id: string;
  title: string;
  append: (reply: string) => boolean;
}

const Target = createContext<InsertionTarget | null>(null);
const Register = createContext<Dispatch<SetStateAction<InsertionTarget | null>> | null>(null);

export function ChapterInsertionProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [target, setTarget] = useState<InsertionTarget | null>(null);
  return (
    <Register value={setTarget}>
      <Target value={target}>{children}</Target>
    </Register>
  );
}

export function useChapterInsertion() {
  return useContext(Target);
}

function replaceChapterText(draft: ManuscriptWrite, chapterId: string, text: string) {
  return {
    ...draft,
    chapters: draft.chapters.map((chapter) =>
      chapter.id === chapterId ? { ...chapter, text } : chapter,
    ),
  };
}

export function useEditableChapter(
  manuscriptId: string,
  chapter: ManuscriptChapter,
  busy: boolean,
  setDraft: Dispatch<SetStateAction<ManuscriptWrite>>,
) {
  const register = useContext(Register);
  useLayoutEffect(() => {
    if (!register || busy) return;
    register({
      id: manuscriptId + ':' + chapter.id,
      title: chapter.title.trim() || 'Untitled chapter',
      append: (reply) => {
        const newText = chapter.text + (chapter.text ? '\n\n' : '') + reply;
        if (newText.length > CHAPTER_TEXT_LIMIT) return false;
        setDraft((draft) => replaceChapterText(draft, chapter.id, newText));
        return true;
      },
    });
    return () => register(null);
  }, [register, manuscriptId, chapter, busy, setDraft]);
}
