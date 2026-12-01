// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/*
 * Purpose: The website's browser speech demo and its copy buttons.
 * Scope: Lists on-device browser voices, opens local plain text files, and speaks the text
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

  /** On-device voices only, with the page's language first. */
  function rank(voices) {
    const lang = (document.documentElement.lang || 'en').toLowerCase();
    const score = (v) => (v.lang.toLowerCase().startsWith(lang) ? 0 : 1);
    return voices
      .filter((voice) => voice.localService)
      .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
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

  function setupSpeech() {
    const form = $('speech');
    if (!form) return;
    const [text, select, rate, rateValue, play, stop, status, file, readAlongBox] = [
      'speech-text',
      'speech-voice',
      'speech-rate',
      'speech-rate-value',
      'speech-play',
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
    let voices = [];
    const chosen = () => voices[Number(select.value)];
    const load = () => {
      const previous = chosen()?.voiceURI;
      voices = rank(synth.getVoices());
      select.replaceChildren(
        ...voices.map((voice, index) => new Option(`${voice.name} (${voice.lang})`, String(index))),
      );
      select.disabled = play.disabled = voices.length === 0;
      if (select.disabled) {
        select.add(new Option('No on-device voices yet'));
      } else if (previous) {
        const index = voices.findIndex((voice) => voice.voiceURI === previous);
        if (index >= 0) select.value = String(index);
      }
    };
    load();
    synth.addEventListener?.('voiceschanged', load);
    setTimeout(() => {
      if (voices.length === 0) {
        select.innerHTML = '<option>No voices found</option>';
        status.textContent =
          'No on-device voice is available. Install a system speech voice or use the TTSNative app.';
      }
    }, 3000);

    rate.addEventListener(
      'input',
      () => (rateValue.textContent = `${Number(rate.value).toFixed(1)}×`),
    );
    stop.addEventListener('click', () => {
      synth.cancel();
      readAlong.highlight(-1);
      stop.disabled = true;
      status.textContent = 'Stopped.';
    });
    file.addEventListener('change', async () => {
      const selected = file.files[0];
      if (!selected) return;
      try {
        // Four bytes per UTF-8 character is a safe upper bound before decoding.
        const limit = text.maxLength;
        if (selected.size > limit * 4) throw new RangeError();
        const content = await selected.text();
        if (content.length > limit) throw new RangeError();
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

    /** The utterance for sentence `index` of `count`, keeping the controls and the highlight in step. */
    const utter = (part, index, count, voice) => {
      const utterance = new SpeechSynthesisUtterance(part);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      }
      utterance.rate = Number(rate.value);
      utterance.onstart = () => {
        stop.disabled = false;
        readAlong.highlight(index);
        if (index === 0) status.textContent = 'Speaking…';
      };
      if (index === count - 1)
        utterance.onend = () => {
          stop.disabled = true;
          readAlong.highlight(-1);
          status.textContent = 'Done.';
        };
      utterance.onerror = (e) => {
        stop.disabled = true;
        if (e.error !== 'interrupted' && e.error !== 'canceled')
          status.textContent = 'The browser couldn’t speak this text.';
      };
      return utterance;
    };
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const words = text.value.trim();
      if (!words) {
        status.textContent = 'Type something to read first.';
        text.focus();
        return;
      }
      synth.cancel();
      const voice = chosen();
      if (!voice) return;
      // One utterance per sentence: the highlight follows along, and long passages aren't cut off.
      const parts = sentences(words, voice?.lang || document.documentElement.lang || 'en');
      readAlong.show(parts);
      parts.forEach((part, index) => synth.speak(utter(part, index, parts.length, voice)));
    });
  }

  setupCopyButtons();
  setupSpeech();
})();
