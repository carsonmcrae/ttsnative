// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/*
 * Purpose: The website's browser speech demo and its copy buttons.
 * Scope: Lists local and opt-in online browser voices, opens local plain text files, and speaks the text
 *   sentence by sentence at the chosen speed with the Web Speech API while
 *   highlighting the sentence being read (as the app does), stops, announces progress to screen
 *   readers, and explains when the browser can't speak. Copy buttons copy a code block.
 * Does NOT belong: TTSNative's own speech (the installed app), page layout (styles.css).
 */
(() => {
  const $ = (id) => document.getElementById(id);

  function setupCopyButtons() {
    for (const button of document.querySelectorAll('[data-copy]')) {
      // The visible word changes with the state; the accessible name keeps saying what it copies.
      const what = button.dataset.copyLabel ?? 'the text';
      const show = (state) => {
        button.textContent = state;
        button.setAttribute('aria-label', `${state} ${what}`);
      };
      button.addEventListener('click', async () => {
        const text = $(button.dataset.copy)?.textContent ?? '';
        try {
          await navigator.clipboard.writeText(text);
          show('Copied');
        } catch {
          show('Select and copy');
        }
        setTimeout(() => show('Copy'), 2000);
      });
    }
  }

  /** Prefer the page language and enhanced voices. */
  function rank(voices) {
    const lang = (document.documentElement.lang || 'en').toLowerCase();
    const score = (v) => (v.lang.toLowerCase().startsWith(lang) ? 0 : 1);
    const enhanced = (voice) => Number(/\b(natural|neural|premium|enhanced)\b/i.test(voice.name));
    return voices.sort(
      (a, b) => score(a) - score(b) || enhanced(b) - enhanced(a) || a.name.localeCompare(b.name),
    );
  }

  /** The text split into sentences; one piece where the browser can't segment text. */
  function sentences(words, lang) {
    if (typeof Intl.Segmenter !== 'function') return [words];
    try {
      const parts = [...new Intl.Segmenter(lang, { granularity: 'sentence' }).segment(words)];
      return parts.map((part) => part.segment.trim()).filter(Boolean);
    } catch {
      return [words]; // a voice can report a language tag the segmenter rejects
    }
  }

  /** The read-along box: shows a passage's sentences and highlights the one being read (-1: none). */
  function readAlongView(box) {
    return {
      show(parts) {
        box.replaceChildren(
          ...parts.map((part) =>
            Object.assign(document.createElement('span'), { textContent: part }),
          ),
        );
        box.hidden = false;
      },
      highlight(index) {
        [...box.children].forEach((span, at) => span.classList.toggle('current', at === index));
      },
    };
  }

  function speechChunks(parts) {
    // Some speech engines cut off long utterances. Queue one short chunk at a time.
    return parts.flatMap((part, index) =>
      (part.match(/.{1,180}(?:\s|$)|.{1,180}/gsu) ?? []).map((value) => ({ value, index })),
    );
  }

  function speakChunks(synth, chunks, session, voice, { isCurrent, start, finish }) {
    function next(position) {
      if (!isCurrent()) return;
      const chunk = chunks[position];
      if (!chunk) {
        finish('Done.');
        return;
      }
      const utterance = new SpeechSynthesisUtterance(chunk.value);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = session.speed;
      utterance.onstart = () => {
        if (isCurrent()) start(chunk.index);
      };
      utterance.onend = () => next(position + 1);
      utterance.onerror = () => {
        if (isCurrent()) finish('The browser couldn’t speak this text.');
      };
      synth.speak(utterance);
    }
    next(0);
  }

  function setupSpeech() {
    const form = $('speech');
    if (!form) return;
    const [text, select, rate, rateValue, play, pause, stop, status, file, readAlongBox] = [
      'speech-text',
      'speech-voice',
      'speech-rate',
      'speech-rate-value',
      'speech-play',
      'speech-pause',
      'speech-stop',
      'speech-status',
      'speech-file',
      'speech-readalong',
    ].map($);
    const readAlong = readAlongView(readAlongBox);
    const synth = globalThis.speechSynthesis;
    if (!synth || typeof globalThis.SpeechSynthesisUtterance !== 'function') {
      select.innerHTML = '<option>Not available</option>';
      status.textContent =
        'This browser can’t speak text aloud. Try a current Chrome, Edge, Firefox or Safari, or install TTSNative.';
      return;
    }
    const online = $('speech-online');
    const onlineOption = $('speech-online-option');
    let voices = [];
    let reading = null;
    const starts = [];
    const maxStartsPerMinute = 6;
    const chosen = () => voices[Number(select.value)];
    const load = () => {
      const previous = chosen()?.voiceURI;
      const available = synth.getVoices();
      onlineOption.hidden = available.every((voice) => voice.localService);
      voices = rank(available.filter((voice) => voice.localService || online.checked));
      select.replaceChildren(
        ...voices.map((voice, index) => {
          const name = voice.name.replace(/^Microsoft (.+?) - .+$/, '$1');
          const source = voice.localService ? '' : ' · Online';
          return new Option(`${name} · ${voice.lang}${source}`, String(index));
        }),
      );
      select.disabled = voices.length === 0;
      play.disabled = select.disabled || Boolean(reading);
      if (select.disabled) {
        select.add(new Option('No on-device voices yet'));
      } else if (previous) {
        const index = voices.findIndex((voice) => voice.voiceURI === previous);
        if (index >= 0) select.value = String(index);
      }
    };
    online.checked = false;
    load();
    online.addEventListener('change', () => {
      if (!reading) status.textContent = '';
      if (reading?.online && !online.checked) stopReading('Online voice stopped.');
      load();
    });
    synth.addEventListener?.('voiceschanged', load);
    setTimeout(() => {
      if (voices.length === 0) {
        select.innerHTML = '<option>No voices found</option>';
        status.textContent = onlineOption.hidden
          ? 'No on-device voice is available. Install a system speech voice or use the TTSNative app.'
          : 'No on-device voice is available. Enable online voices or install a system voice.';
      }
    }, 3000);

    rate.addEventListener(
      'input',
      () => (rateValue.textContent = `${Number(rate.value).toFixed(1)}×`),
    );
    const finish = (message) => {
      reading = null;
      readAlong.highlight(-1);
      pause.textContent = 'Pause';
      pause.disabled = stop.disabled = true;
      play.disabled = !voices.length;
      status.textContent = message;
    };
    const stopReading = (message) => {
      finish(message);
      synth.cancel();
      if (synth.paused) synth.resume();
    };
    stop.addEventListener('click', () => stopReading('Stopped.'));
    pause.addEventListener('click', () => {
      if (!reading) return;
      reading.paused = !reading.paused;
      if (reading.paused) synth.pause();
      else synth.resume();
      pause.textContent = reading.paused ? 'Resume' : 'Pause';
      status.textContent = reading.paused ? 'Paused.' : 'Speaking…';
    });
    globalThis.addEventListener('pagehide', () => {
      if (reading) stopReading('Stopped.');
    });
    file.addEventListener('change', async () => {
      const selected = file.files[0];
      if (!selected) return;
      try {
        // Four bytes per UTF-8 character is a safe upper bound before decoding.
        const limit = text.maxLength;
        if (selected.size > limit * 4) throw new RangeError('Text file exceeds the byte limit.');
        const content = await selected.text();
        if (content.length > limit) throw new RangeError('Text file exceeds the character limit.');
        if (!content.trim()) {
          status.textContent = 'This text file is empty.';
          return;
        }
        if (!stop.disabled) stop.click();
        text.value = content;
        readAlongBox.hidden = true;
        status.textContent = 'Text file opened.';
      } catch (error) {
        status.textContent =
          error instanceof RangeError
            ? `Choose a text file with ${text.maxLength.toLocaleString()} characters or fewer.`
            : 'The browser couldn’t open this text file.';
      } finally {
        file.value = '';
      }
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const voice = chosen();
      if (!voice || reading) return;
      const words = text.value.trim();
      if (!words) {
        status.textContent = 'Type something to read first.';
        text.focus();
        return;
      }
      if (words.length > text.maxLength) {
        status.textContent = 'Shorten the passage before speaking it.';
        return;
      }
      const now = performance.now();
      while (starts.length && now - starts[0] >= 60_000) starts.shift();
      if (starts.length >= maxStartsPerMinute) {
        const wait = Math.ceil((60_000 - (now - starts[0])) / 1000);
        status.textContent = `Too many starts. Try again in ${wait} seconds.`;
        return;
      }
      starts.push(now);
      const parts = sentences(words, voice.lang);
      const session = { paused: false, speed: Number(rate.value), online: !voice.localService };
      reading = session;
      play.disabled = true;
      stop.disabled = false;
      status.textContent = 'Starting…';
      readAlong.show(parts);
      speakChunks(synth, speechChunks(parts), session, voice, {
        isCurrent: () => reading === session,
        start(index) {
          pause.disabled = false;
          readAlong.highlight(index);
          if (!session.paused) status.textContent = 'Speaking…';
        },
        finish,
      });
    });
  }

  setupCopyButtons();
  setupSpeech();
})();
