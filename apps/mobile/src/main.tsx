// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Provide a shared offline reader for the two phone packages.
 * Scope: Simple TTS, native file selection, local library and resume controls.
 * Does NOT belong: Desktop server calls or access to paired LAN resources.
 */

import { useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BookOpen,
  Volume2,
  Settings,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Bookmark,
} from 'lucide-react';
import { formatDuration, pluralize } from '../../web/src/lib/format';
import { maxText, portable, newBook } from './reader';
import { useReader } from './useReader';
import { Plans, Controls } from './Options';
import { BookNavigation } from './BookNavigation';
import './style.css';

const tabs = [
  ['Speak', Volume2],
  ['Library', BookOpen],
  ['Settings', Settings],
] as const;
type Props = { state: ReturnType<typeof useReader> };
function BookTools({ state }: Props) {
  const { book, books, ready, mark, marked, minutes, setMinutes } = state;
  return (
    <>
      {book && books.some((b) => b.id === book.id) && (
        <button disabled={!ready} onClick={mark}>
          <Bookmark />
          {marked ? 'Remove bookmark' : 'Bookmark passage'}
        </button>
      )}
      <label>
        Sleep timer
        <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {[0, 5, 10, 20, 30, 60].map((n) => (
            <option value={n} key={n}>
              {n ? n + ' minutes' : 'Off'}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
function ExportCopy({ state }: Props) {
  const { d, book, current, title, text, saving } = state;
  if (!current) return null;
  const cursor = current.offset;
  function share() {
    d.stop();
    try {
      const item = book ?? newBook(text, title);
      d.request({ action: 'share', text: portable({ ...item, cursor }) }, 'Preparing copy…');
    } catch {
      d.setError('Remove invalid characters before exporting.');
    }
  }
  return (
    <button disabled={saving || !!d.busy} onClick={share}>
      Export reader copy
    </button>
  );
}
function ReadingProgress({ state: { pdf, index, rows } }: Props) {
  return (
    <small>
      {pdf && 'Page ' + pdf.page + ' of ' + pdf.total + ' · '}Passage {index + 1} of {rows.length}
      {pdf && pdf.skipped > 0 && (
        <>
          <br />
          <span>Skipped {pluralize(pdf.skipped, 'page')} without readable text.</span>
        </>
      )}
    </small>
  );
}
function Speak({ state }: Props) {
  const passage = useRef<HTMLElement>(null);
  const {
    mode,
    title,
    saving,
    startDraft,
    setTitle,
    text,
    setText,
    setIndex,
    d,
    index,
    rows,
    setLarge,
    large,
    current,
    playAt,
    stop,
    setMode,
    ready,
    keep,
    pro,
    book,
  } = state;
  return (
    <section>
      <div className="line">
        <h1>{mode === 'draft' ? 'Simple TTS' : title || 'Reading'}</h1>
        {mode === 'read' && (
          <button disabled={saving} onClick={startDraft}>
            New text
          </button>
        )}
      </div>
      {mode === 'draft' ? (
        <>
          <label>
            Title
            <input
              readOnly={d.importing}
              value={title}
              maxLength={100}
              placeholder="Optional"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Text
            <textarea
              readOnly={d.importing}
              value={text}
              maxLength={maxText}
              placeholder="Paste a passage to hear it aloud…"
              onChange={(e) => {
                setText(e.target.value);
                setIndex(0);
              }}
            />
          </label>
          <button
            onClick={() => d.request({ action: 'import' }, 'Opening files…')}
            disabled={!!d.busy}
          >
            Open TXT, Markdown, PDF or reader copy
          </button>
          <small>
            PDFs need readable text. Pages without text are skipped. Up to 4 MB and 500 pages.
            Android requires version 15 or later.
          </small>
        </>
      ) : (
        <>
          <div className="line">
            <ReadingProgress state={state} />
            <button onClick={() => setLarge((v) => !v)}>
              {large ? 'Smaller text' : 'Larger text'}
            </button>
          </div>
          <article ref={passage} tabIndex={-1} className={large ? 'large' : ''}>
            {current?.words}
          </article>
          <input
            type="range"
            min={0}
            max={rows.length - 1}
            value={index}
            aria-label="Passage"
            onChange={(e) => playAt(Number(e.target.value), false)}
          />
        </>
      )}
      <Controls device={d} />
      <div className="transport">
        <button
          aria-label="Previous passage"
          disabled={!index || d.importing}
          onClick={() => playAt(index - 1, d.playing)}
        >
          <SkipBack />
        </button>
        <button
          className="primary"
          disabled={!current || d.importing}
          onClick={() => (d.playing ? stop() : playAt(index, true))}
        >
          {d.playing ? (
            <>
              <Pause />
              Pause
            </>
          ) : (
            <>
              <Play />
              Read aloud
            </>
          )}
        </button>
        <button
          aria-label="Next passage"
          disabled={index + 1 >= rows.length || d.importing}
          onClick={() => playAt(index + 1, d.playing)}
        >
          <SkipForward />
        </button>
      </div>
      <small>
        {pluralize(rows.length, 'passage')} · {formatDuration(text.length / (15 * d.rate))}{' '}
        estimated
      </small>
      {mode === 'read' && !book && (
        <button
          onClick={() => {
            stop();
            setMode('draft');
            setIndex(0);
          }}
        >
          Edit text
        </button>
      )}
      <button disabled={!ready} onClick={keep}>
        {pro ? 'Save to library' : 'Save to library · Pro'}
      </button>
      <ExportCopy state={state} />
      {pro && mode === 'read' && (
        <>
          <BookTools state={state} />
          <BookNavigation
            rows={rows}
            current={index}
            marks={book?.marks}
            jump={(target, continueReading) => {
              playAt(target, continueReading && d.playing);
              requestAnimationFrame(() => {
                passage.current?.focus({ preventScroll: true });
                passage.current?.scrollIntoView({ block: 'start' });
              });
            }}
          />
        </>
      )}
    </section>
  );
}
function Library({ state }: Props) {
  const { query, setQuery, books, saving, open, confirm, setConfirm, remove, show } = state;
  return (
    <section>
      <h1>Library</h1>
      <label>
        Search titles
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {!books.length && !saving && (
        <p>Save a reading from Speak with Pro. Your books stay on this device.</p>
      )}
      {books
        .filter((b) => b.title.toLowerCase().includes(query.toLowerCase()))
        .map((b) => (
          <div key={b.id} className="entry">
            <button disabled={saving} onClick={() => open(b)}>
              {b.title} · {Math.floor((100 * b.cursor) / b.text.length)}%
            </button>
            {confirm === b.id ? (
              <>
                <p>Remove this local copy? Export a copy first to keep it.</p>
                <button onClick={() => setConfirm('')}>Cancel</button>
                <button disabled={saving} onClick={() => void remove(b.id)}>
                  Confirm removal
                </button>
              </>
            ) : (
              <button onClick={() => setConfirm(b.id)}>Remove</button>
            )}
          </div>
        ))}
      <button onClick={() => show('Speak')}>Back to Speak</button>
    </section>
  );
}
function App() {
  const state = useReader();
  const { tab, pro, d, saving, notice, show } = state;
  return (
    <main>
      <header>
        <Volume2 aria-hidden="true" />
        <strong>TTSNative</strong>
        <span>{pro ? (d.store.supportsPurchases === false ? 'Pro test' : 'Pro') : 'Light'}</span>
      </header>
      {d.error && (
        <aside role="alert">
          {d.error}
          <button
            disabled={!!d.busy}
            onClick={() => {
              d.stop();
              d.setError('');
              if (d.retryFile) d.request({ action: 'import' }, 'Opening files…');
              else d.request({ action: 'init' }, 'Checking device…');
            }}
          >
            {d.retryFile ? 'Choose another file' : 'Check device'}
          </button>
        </aside>
      )}
      <output>{saving ? 'Saving or loading…' : d.busy || notice}</output>
      {tab === 'Speak' && <Speak state={state} />}
      {tab === 'Library' && <Library state={state} />} {tab === 'Settings' && <Plans device={d} />}
      <nav>
        {tabs.map(([label, Icon]) => (
          <button
            key={label}
            aria-current={tab === label ? 'page' : undefined}
            disabled={saving || d.importing}
            onClick={() => show(label)}
          >
            <Icon aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
