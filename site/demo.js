// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/*
 * Purpose: The website's browser speech demo and its copy buttons.
 * Scope: Lists local and online browser voices, validates pasted text, and speaks the text
 *   sentence by sentence at the chosen speed with the Web Speech API while
 *   highlighting the sentence being read (as the app does), stops, announces progress to screen
 *   readers, and explains when the browser can't speak. Copy buttons copy a code block.
 * Does NOT belong: TTSNative's own speech (the installed app), page layout (styles.css).
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const samples = [...document.querySelectorAll('.home-voice-samples audio')];

  function pauseSamples(except) {
    for (const sample of samples) {
      if (sample !== except && !sample.paused) sample.pause();
    }
  }

  const observedSamples = new Set();
  for (const sample of samples) {
    sample.addEventListener('pause', () => observedSamples.delete(sample));
    sample.addEventListener('ended', () => observedSamples.delete(sample));
    sample.addEventListener('play', () => {
      if (sample.paused) return;
      observedSamples.add(sample);
      // A second recording can become unpaused before its queued play event arrives.
      if (samples.some((other) => !other.paused && !observedSamples.has(other))) return;
      pauseSamples(sample);
      $('speech-stop')?.click();
    });
  }

  if (samples.length) globalThis.addEventListener('pagehide', () => pauseSamples());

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
        const unchanged =
          parts.length === box.children.length &&
          parts.every((part, index) => part === box.children[index].textContent);
        if (!unchanged) {
          box.replaceChildren(
            ...parts.map((part) =>
              Object.assign(document.createElement('span'), { textContent: part }),
            ),
          );
        }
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
    const [text, select, rate, rateValue, play, pause, stop, status, readAlongBox] = [
      'speech-text',
      'speech-voice',
      'speech-rate',
      'speech-rate-value',
      'speech-play',
      'speech-pause',
      'speech-stop',
      'speech-status',
      'speech-readalong',
    ].map($);
    const count = $('speech-count');
    const formatCount = new Intl.NumberFormat(document.documentElement.lang);
    const updateCount = () => {
      count.textContent =
        formatCount.format(text.value.length) + ' / ' + formatCount.format(text.maxLength);
    };
    text.addEventListener('input', () => {
      updateCount();
      if (text.hasAttribute('aria-invalid')) {
        text.removeAttribute('aria-invalid');
        status.textContent = '';
      }
    });
    updateCount();
    const readAlong = readAlongView(readAlongBox);
    const synth = globalThis.speechSynthesis;
    if (!synth || typeof globalThis.SpeechSynthesisUtterance !== 'function') {
      select.replaceChildren(new Option('Not available'));
      status.textContent =
        'This browser can’t speak text aloud. Try a current Chrome, Edge, Firefox or Safari, or install TTSNative.';
      return;
    }
    const onlineHelp = $('speech-online-help');
    let voices = [];
    let reading = null;
    let selectedVoice;
    const chosen = () => voices[Number(select.value)];
    select.addEventListener('change', () => {
      selectedVoice = chosen()?.voiceURI;
    });
    const load = () => {
      voices = rank([...synth.getVoices()]);
      const onDevice = Object.assign(document.createElement('optgroup'), { label: 'On device' });
      const online = Object.assign(document.createElement('optgroup'), { label: 'Online' });
      voices.forEach((voice, index) => {
        const name = voice.name.replace(/^Microsoft (.+?) - .+$/, '$1');
        const source = voice.localService ? '' : ' · Online';
        const group = voice.localService ? onDevice : online;
        group.append(new Option(name + ' · ' + voice.lang + source, String(index)));
      });
      select.replaceChildren(...[onDevice, online].filter((group) => group.children.length));
      onlineHelp.hidden = online.children.length === 0;
      select.disabled = voices.length === 0;
      play.disabled = select.disabled || Boolean(reading);
      if (select.disabled) {
        select.add(new Option('Loading voices…'));
      } else if (selectedVoice) {
        const index = voices.findIndex((voice) => voice.voiceURI === selectedVoice);
        if (index >= 0) select.value = String(index);
      }
    };
    load();
    synth.addEventListener?.('voiceschanged', load);
    setTimeout(() => {
      if (voices.length === 0) {
        select.replaceChildren(new Option('No voices found'));
        status.textContent =
          'No browser voices are available. Install a system voice or use TTSNative.';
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
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const voice = chosen();
      if (!voice || reading) return;
      const words = text.value.trim();
      if (words.length < text.minLength) {
        text.setAttribute('aria-invalid', 'true');
        status.textContent = 'Enter at least ' + text.minLength + ' characters to speak.';
        text.focus();
        return;
      }
      if (text.value.length > text.maxLength) {
        text.setAttribute('aria-invalid', 'true');
        text.focus();
        status.textContent = 'Shorten the passage before speaking it.';
        return;
      }
      if (
        !voice.localService &&
        !globalThis.confirm('Send this text to your browser’s speech provider for online playback?')
      ) {
        status.textContent = 'Online playback canceled.';
        return;
      }
      text.removeAttribute('aria-invalid');
      pauseSamples();
      const parts = sentences(words, voice.lang);
      const session = { paused: false, speed: Number(rate.value) };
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
