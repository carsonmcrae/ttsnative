// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Coordinate phone library state, playback and timers.
 * Scope: Load reader copies and track only committed library entries.
 * Does NOT belong: Presentation or native payment decisions.
 */
import { useState, useMemo, useEffect, useRef, useEffectEvent } from 'react';
import {
  passages,
  locate,
  newBook,
  copyFromFile,
  pdfPages,
  currentPage,
  type Book,
} from './reader';
import { putBook, removeBook, allBooks } from './library';
import type { Reply } from './native';
import { useDevice } from './useDevice';
type Tab = 'Speak' | 'Library' | 'Settings';
type ReadingFile = Extract<Reply, { event: 'file' }>;
function readingCopy({ name, text, pdf, pageOffsets }: ReadingFile) {
  if (pdf) return { entry: newBook(text, ''), pages: pdfPages(text, pageOffsets ?? []) };
  const entry = name.toLowerCase().endsWith('.json') ? copyFromFile(text) : newBook(text, name);
  return { entry, pages: undefined };
}

function loadFile(
  reply: ReadingFile,
  open: (book: Book, saved: boolean, pages?: ReturnType<typeof pdfPages>) => void,
  setNotice: (s: string) => void,
  setError: (msg: string, retry: boolean) => void,
) {
  try {
    const { entry, pages } = readingCopy(reply);
    open(entry, false, pages);
    if (pages) setNotice('Opened a temporary PDF text copy. Check reading order before saving.');
  } catch {
    setError(
      reply.pdf
        ? 'Couldn’t open this PDF text. Try a shorter text copy.'
        : 'Couldn’t open this file. Try UTF-8 TXT, Markdown or a valid reader copy.',
      true,
    );
  }
}

function revisedPassage(
  text: string,
  title: string,
  current: ReturnType<typeof passages>[number],
  value: string,
  { book, books }: Pick<ReturnType<typeof useShelf>, 'book' | 'books'>,
  pdf: ReturnType<typeof pdfPages> | undefined,
) {
  const start = current.offset;
  const end = start + current.words.length;
  const revised = text.slice(0, start) + value + text.slice(end);
  const delta = value.length - current.words.length;
  const shift = (offset: number) => (offset >= end ? offset + delta : Math.min(offset, start));
  const updated = passages(revised);
  const position = locate(updated, start);
  // Keep a saved original, including its cursor and bookmarks. Only an explicit
  // Save to library can commit this new copy.
  const saved = books.some((item) => item.id === book?.id);
  const copy = newBook(revised, saved ? title.slice(0, 91) + ' (edited)' : title);
  copy.cursor = updated[position]!.offset;
  copy.marks = [...new Set(book?.marks.map(shift))];

  return { copy, updated, position, pdf: pdf && { ...pdf, offsets: pdf.offsets.map(shift) } };
}

export function useReader() {
  const [tab, setTab] = useState<Tab>('Speak');
  const [text, setText] = useState('');
  const [pdf, setPdf] = useState<ReturnType<typeof pdfPages>>();
  const [title, setTitle] = useState('');
  const [index, setIndex] = useState(0);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState<'draft' | 'read'>('draft');
  const [large, setLarge] = useState(false);
  const rows = useMemo(() => passages(text), [text]);
  const current = rows[index];
  const d = useDevice({ move: followPosition, finished: next, slept: timerExpired }, (reply) =>
    loadFile(reply, open, setNotice, d.setError),
  );
  const shelf = useShelf(d.setError, setNotice, reset);
  const { book, setBook, books, save, saving, refresh, setConfirm } = shelf;
  const timer = useTimer(d, setNotice);
  const { setMinutes } = timer;
  const pro = d.store.active;
  const stop = d.stop;
  function show(tab: Tab) {
    stop();
    setTab(tab);
    setQuery('');
    setNotice('');
    setConfirm('');
    d.setError('');
    if (tab === 'Library') void refresh();
  }
  function open(item: Book, saved = true, pages?: ReturnType<typeof pdfPages>) {
    show('Speak');
    setMinutes(0);
    setPdf(pages);
    setText(item.text);
    setTitle(item.title);
    setBook(item);
    setMode('read');
    setIndex(locate(passages(item.text), item.cursor));
    setNotice(saved ? '' : 'Opened a temporary copy.');
  }
  function reset() {
    setBook(undefined);
    setPdf(undefined);
    setText('');
    setTitle('');
    setIndex(0);
    setMode('draft');
    setMinutes(0);
  }
  function timerExpired() {
    setMinutes(0);
    setNotice('Sleep timer finished.');
  }
  function followPosition(position: number) {
    if (position === index) return;
    setIndex(position);
    const row = rows[position];
    if (row && book && pro && books.some((b) => b.id === book.id))
      void shelf.moveCursor(book, row.offset);
  }
  function playAt(position: number, play: boolean) {
    const row = rows[position];
    if (!row) {
      stop();
      return;
    }
    setNotice('');
    followPosition(position);
    setMode('read');
    if (play) d.speak(rows, position, timer.remaining());
    else stop();
  }
  function next(queued: boolean) {
    if (queued || index + 1 >= rows.length) {
      if (queued) followPosition(rows.length - 1);
      setMinutes(0);
      stop();
      setNotice('Finished reading.');
      return;
    }
    playAt(index + 1, true);
  }
  function keep() {
    if (!pro) {
      show('Settings');
      return;
    }
    stop();
    if (!current || text.includes('\0')) {
      d.setError('Remove invalid characters before saving.');
      return;
    }
    const item = { ...(book ?? newBook(text, title)), cursor: current.offset };
    setMode('read');

    void save(item, 'Saved to this device.');
  }
  return {
    tab,
    text,
    setText,
    title,
    setTitle,
    index,
    setIndex,
    ...shelf,
    query,
    setQuery,
    ...timer,
    notice,
    mode,
    setMode,
    large,
    setLarge,
    rows,
    current,
    pdf: currentPage(pdf, current?.offset ?? 0),
    d,
    pro,
    stop,
    show,
    open,
    startDraft: () => {
      show('Speak');
      reset();
    },
    revise: (value: string, replay: boolean) => {
      const edit = revisedPassage(text, title, current!, value, shelf, pdf);
      if (book) {
        setBook(edit.copy);
        setTitle(edit.copy.title);
      }
      setText(edit.copy.text);
      setIndex(edit.position);
      setPdf(edit.pdf);
      setNotice('Temporary edit. Save or export this copy to keep it.');
      if (replay) d.speak(edit.updated, edit.position, timer.remaining());
    },
    playAt,
    keep,
    mark: () => {
      stop();
      shelf.toggleBookmark(current!.offset);
    },
    marked: book?.marks.includes(current?.offset ?? -1),
    ready: !!current && !saving && !d.importing,
  };
}

function useTimer(d: ReturnType<typeof useDevice>, setNotice: (s: string) => void) {
  const [selection, setSelection] = useState({ minutes: 0, deadline: 0 });
  function setMinutes(minutes: number) {
    const sleepMs = minutes * 60_000;
    setSelection({ minutes, deadline: sleepMs ? Date.now() + sleepMs : 0 });
    d.timer(sleepMs);
  }
  const endTimer = useEffectEvent(() => {
    d.stop();
    setMinutes(0);
    setNotice('Sleep timer finished.');
  });
  // A native queue owns the deadline while the WebView is suspended. Changing
  // passage keeps the original deadline, even if the previous queue was paused.
  useEffect(() => {
    if (!selection.deadline || d.queued) return;
    const timeout = window.setTimeout(endTimer, Math.max(0, selection.deadline - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [selection, d.queued]);
  function remaining() {
    return selection.deadline ? Math.max(1, selection.deadline - Date.now()) : 0;
  }
  return { minutes: selection.minutes, setMinutes, remaining };
}
function useShelf(
  setError: (s: string) => void,
  setNotice: (s: string) => void,
  reset: () => void,
) {
  const [book, setBook] = useState<Book>();
  const [books, setBooks] = useState<Book[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState('');
  const generation = useRef(0);
  const writes = useRef(Promise.resolve());
  const pending = useRef<Book | undefined>(undefined);
  function toggleBookmark(cursor: number) {
    if (!book) return;
    if (book.marks.length >= 10000 && !book.marks.includes(cursor)) {
      setError('Remove a bookmark before adding another.');
      return;
    }
    const marks = book.marks.includes(cursor)
      ? book.marks.filter((m) => m !== cursor)
      : [...book.marks, cursor];
    void save({ ...book, cursor, marks }, 'Bookmarks updated.');
  }
  function moveCursor(item: Book, cursor: number) {
    // Advancing while a bookmark is being written must not put stale marks back.
    const latest = pending.current?.id === item.id ? pending.current : item;
    return save({ ...latest, cursor }, '');
  }
  async function refresh() {
    setSaving(true);
    try {
      setBooks(await allBooks());
    } catch {
      setError('Storage unavailable. Reopen Library to retry.');
    } finally {
      setSaving(false);
    }
  }
  async function save(item: Book, message: string) {
    const ticket = ++generation.current;
    pending.current = item;
    if (message) setError('');
    setSaving(true);
    try {
      const commit = writes.current.then(() => putBook(item));
      writes.current = commit.then(
        () => undefined,
        () => undefined,
      );
      await commit;
      if (ticket === generation.current) {
        setBook(item);
        setBooks((old) => [item, ...old.filter((b) => b.id !== item.id)]);
        if (message) setNotice(message);
      }
    } catch {
      setError('Could not save. Keep this book open and retry or export a copy.');
    } finally {
      if (ticket === generation.current) {
        pending.current = undefined;
        setSaving(false);
      }
    }
  }
  async function remove(id: string) {
    setSaving(true);
    try {
      await removeBook(id);
      setBooks((old) => old.filter((b) => b.id !== id));
      setConfirm('');
      if (book?.id === id) reset();
    } catch {
      setError('Could not remove this book. Try again.');
    } finally {
      setSaving(false);
    }
  }
  return {
    book,
    setBook,
    books,
    saving,
    confirm,
    setConfirm,
    save,
    moveCursor,
    toggleBookmark,
    refresh,
    remove,
  };
}
