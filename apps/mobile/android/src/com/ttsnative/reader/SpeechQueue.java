// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Own one bounded, in-memory book and its playback cursor.
 * Scope: Serialized transport, stale utterance rejection, word resume and monotonic deadlines.
 * Does NOT belong: Android intents, disk storage, UI or selecting a speech engine.
 */

package com.ttsnative.reader;

final class SpeechQueue {
    enum Step { IGNORE, WAIT, SPEAK, POSITION, DONE, SLEPT, INTERRUPTED, PLAY, VOICE }
    static final int MAX_PASSAGES = 20_000;
    private static final long IDLE_MS = 600_000;
    private final String[] passages;
    final long id;
    final String voice;
    final float rate;
    private int index, resumeOffset, speakingFrom, serial;
    private long sleepAt, watchdog;
    private boolean ready, paused, ended, started;
    private String utterance;

    SpeechQueue(long id, String[] passages, int index, double rate, String voice, long sleepMs, long now) {
        if (passages.length > MAX_PASSAGES || index < 0 || index >= passages.length
                || !(rate >= 0.5 && rate <= 2) || voice == null) throw new IllegalArgumentException();
        int total = 0;
        for (String passage : passages) {
            if (passage == null || passage.isEmpty() || passage.length() > 650
                    || (total += passage.length()) > 500_000) throw new IllegalArgumentException();
        }
        this.passages = passages.clone();
        this.id = id;
        this.index = index;
        this.rate = (float) rate;
        this.voice = voice;
        watchdog = now + 15_000;
        sleepAt = deadline(now, sleepMs);
    }

    int index() { return index; }
    int count() { return passages.length; }
    boolean paused() { return paused; }
    boolean started() { return started; }
    String utterance() { return utterance; }
    String text() { return passages[index].substring(speakingFrom); }
    long nextCheck() { return Math.min(watchdog, sleepAt); }

    private static long deadline(long now, long sleepMs) {
        if (sleepMs < 0 || sleepMs > 7_200_000) throw new IllegalArgumentException();
        return sleepMs == 0 ? Long.MAX_VALUE : now + sleepMs;
    }

    Step poll(long now) {
        if (ended) return Step.IGNORE;
        if (now >= sleepAt) return finish(Step.SLEPT);
        if (now >= watchdog) return finish(!ready ? Step.VOICE : paused ? Step.INTERRUPTED : Step.PLAY);
        return Step.WAIT;
    }

    Step timer(long now, long sleepMs) {
        Step due = poll(now);
        if (due != Step.WAIT) return due;
        sleepAt = deadline(now, sleepMs);
        if (paused && ready) idle(now);
        return Step.WAIT;
    }

    Step ready(long now) {
        Step due = poll(now);
        if (due != Step.WAIT || ready) return due;
        ready = true;
        return prepare(now);
    }

    private void idle(long now) {
        watchdog = sleepAt == Long.MAX_VALUE ? now + IDLE_MS : sleepAt;
    }

    private Step prepare(long now) {
        utterance = null;
        started = false;
        if (!ready) return Step.POSITION;
        if (paused) {
            idle(now);
            return Step.POSITION;
        }
        speakingFrom = resumeOffset;
        utterance = Integer.toString(++serial);
        watchdog = now + 20_000;
        return Step.SPEAK;
    }

    Step control(String command, long now) {
        Step due = poll(now);
        if (due != Step.WAIT) return due;
        switch (command) {
            case "stop": return finish(Step.INTERRUPTED);
            case "pause":
                if (paused) return Step.IGNORE;
                paused = true;
                break;
            case "resume":
                if (!paused) return Step.IGNORE;
                paused = false;
                break;
            case "next": case "previous":
                index = Math.max(0, Math.min(passages.length - 1, index + ("next".equals(command) ? 1 : -1)));
                resumeOffset = 0;
                break;
            default: return Step.IGNORE;
        }
        return prepare(now);
    }

    private boolean matches(String token) {
        return !ended && utterance != null && utterance.equals(token);
    }

    Step start(String token, long now) {
        if (!matches(token) || started) return Step.IGNORE;
        Step due = poll(now);
        if (due != Step.WAIT) return due;
        started = true;
        watchdog = now + 300_000;
        return Step.POSITION;
    }

    void range(String token, int start, int end) {
        if (!matches(token) || !started || start < 0 || start >= end
                || end > passages[index].length() - speakingFrom) return;
        int offset = speakingFrom + start;
        if (!Character.isLowSurrogate(passages[index].charAt(offset)))
            resumeOffset = Math.max(resumeOffset, offset);
    }

    Step completed(String token, long now) {
        if (!matches(token)) return Step.IGNORE;
        Step due = poll(now);
        if (due != Step.WAIT) return due;
        // Do not silently advance when a broken engine never reported actual playback.
        if (!started) return finish(Step.PLAY);
        if (index + 1 == passages.length) return finish(Step.DONE);
        index++;
        resumeOffset = 0;
        return prepare(now);
    }

    Step failed(String token, boolean stopped) {
        if (!matches(token)) return Step.IGNORE;
        return finish(stopped ? Step.INTERRUPTED : Step.PLAY);
    }

    Step finish(Step reason) {
        if (ended) return Step.IGNORE;
        ended = true;
        utterance = null;
        return reason;
    }
}
