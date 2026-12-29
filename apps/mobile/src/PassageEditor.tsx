// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Edit the current passage while following the phone reader.
 * Scope: Stop the queue before typing, bound the replacement, and confirm or abandon it.
 * Does NOT belong: Writing the library or granting access to Pro.
 */
import { useRef, useState } from 'react';
import type { useReader } from './useReader';
import { maxText, type Passage } from './reader';

export function PassageEditor({
  state,
  current,
}: Readonly<{
  state: ReturnType<typeof useReader>;
  current: Passage;
}>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState('');
  const value = draft.trim();
  const limit = maxText - state.text.length + current.words.length;
  const disabled =
    !value ||
    value === current.words ||
    value.length > limit ||
    value.includes('\0') ||
    state.text.includes('\0');
  function apply(replay: boolean) {
    state.revise(value, replay);
    dialog.current!.close();
  }
  return (
    <>
      <button
        disabled={!state.ready}
        onClick={() => {
          state.stop();
          setDraft(current.words);
          dialog.current!.showModal();
        }}
      >
        Edit passage
      </button>
      <dialog ref={dialog} aria-label="Edit passage">
        <section>
          <label>
            Passage text
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} />
          </label>
          <small>
            Edits stay in a temporary copy. Export it or save it as a new book to keep your changes.
          </small>
          {value.length > limit && (
            <p role="alert">Shorten the passage by {value.length - limit} characters.</p>
          )}
          <button className="primary" disabled={disabled} onClick={() => apply(true)}>
            Apply and replay
          </button>
          <button disabled={disabled} onClick={() => apply(false)}>
            Apply edit
          </button>
          <button onClick={() => dialog.current!.close()}>Cancel</button>
        </section>
      </dialog>
    </>
  );
}
