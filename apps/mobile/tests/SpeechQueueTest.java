// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the exact Android narration state machine on an ordinary JVM.
 * Scope: Book limits, callbacks, cursor, transport, word offsets, sleep and failure deadlines.
 * Does NOT belong: Emulating notification rendering, the audio route or a real system voice.
 */

package com.ttsnative.reader;

import com.ttsnative.reader.SpeechQueue.Step;
import java.util.Arrays;

public final class SpeechQueueTest {
    private static void check(boolean condition) {
        if (!condition) throw new AssertionError("Unexpected narration state");
    }

    private static void reject(Runnable attempt) {
        try {
            attempt.run();
            throw new AssertionError("Malformed narration was accepted");
        } catch (IllegalArgumentException expected) { /* Input refused before speaking. */ }
    }

    private static SpeechQueue book() {
        return new SpeechQueue(7, new String[]{"First", "A blue boat floats", "Last"}, 1, 1.5, "", 0, 100);
    }

    private static void bounds() {
        String[] maximum = new String[20_000];
        Arrays.fill(maximum, "x".repeat(25));
        SpeechQueue accepted = new SpeechQueue(9, maximum, 19_999, 0.5, "local", 7_200_000, 0);
        maximum[19_999] += "z";
        check(accepted.count() == 20_000 && accepted.text().length() == 25);
        reject(() -> new SpeechQueue(9, maximum, 0, 1, "", 0, 0));
        String[] many = new String[20_001];
        Arrays.fill(many, "x");
        reject(() -> new SpeechQueue(1, many, 0, 1, "", 0, 0));
        reject(() -> new SpeechQueue(1, new String[0], 0, 1, "", 0, 0));
        for (String bad : new String[]{null, "", "x".repeat(649) + "\ud83d\udcd6"})
            reject(() -> new SpeechQueue(1, new String[]{bad}, 0, 1, "", 0, 0));
        String[] row = {"x".repeat(650)};
        check(new SpeechQueue(1, row, 0, 2, "", 0, 0).count() == 1);
        for (int index : new int[]{-1, 1})
            reject(() -> new SpeechQueue(1, row, index, 1, "", 0, 0));
        for (double value : new double[]{0.49, 2.1, Double.NaN, Double.POSITIVE_INFINITY})
            reject(() -> new SpeechQueue(1, row, 0, value, "", 0, 0));
        reject(() -> new SpeechQueue(1, row, 0, 1, null, 0, 0));
        reject(() -> book().timer(200, -1));
        reject(() -> book().timer(200, 7_200_001));
    }

    private static void callbackOrder() {
        SpeechQueue q = book();
        check(q.ready(101) == Step.SPEAK && q.index() == 1 && !q.started());
        String first = q.utterance();
        check(q.start(first, 102) == Step.POSITION && q.started());
        check(q.start(first, 103) == Step.IGNORE && q.ready(104) == Step.WAIT);
        check(q.completed(first, 105) == Step.SPEAK && q.index() == 2 && q.text().equals("Last"));
        String next = q.utterance();
        check(q.completed(first, 106) == Step.IGNORE && q.failed(first, true) == Step.IGNORE);
        check(q.start(next, 107) == Step.POSITION);
        check(q.completed(next, 108) == Step.DONE);
        check(q.completed(next, 109) == Step.IGNORE && q.control("stop", 110) == Step.IGNORE);
        check(q.failed(next, false) == Step.IGNORE && q.timer(111, 1) == Step.IGNORE);
    }

    private static void resume() {
        SpeechQueue q = book();
        check(q.ready(101) == Step.SPEAK);
        String token = q.utterance();
        check(q.start(token, 102) == Step.POSITION);
        q.range(token, 2, 6);
        check(q.control("pause", 103) == Step.POSITION && q.paused());
        check(q.failed(token, true) == Step.IGNORE);
        check(q.control("resume", 104) == Step.SPEAK && q.text().equals("blue boat floats"));
        check(q.start(q.utterance(), 105) == Step.POSITION);
        q.range(token, 12, 18);
        q.range(q.utterance(), 5, 9);
        q.range(q.utterance(), 0, 3);
        q.range(q.utterance(), 9, 70);
        check(q.control("pause", 106) == Step.POSITION);
        check(q.control("resume", 107) == Step.SPEAK && q.text().equals("boat floats"));
        check(q.control("stop", 108) == Step.INTERRUPTED && q.poll(109) == Step.IGNORE);

        SpeechQueue unicode = new SpeechQueue(1, new String[]{"\ud83d\udcd6 Book"}, 0, 1, "", 0, 0);
        unicode.ready(1);
        unicode.start(unicode.utterance(), 2);
        unicode.range(unicode.utterance(), 1, 2);
        unicode.control("pause", 3);
        unicode.control("resume", 4);
        check(unicode.text().equals("\ud83d\udcd6 Book"));
    }

    private static void transport() {
        SpeechQueue q = book();
        check(q.control("pause", 101) == Step.POSITION && q.paused());
        check(q.ready(102) == Step.POSITION && q.utterance() == null);
        check(q.control("previous", 103) == Step.POSITION && q.index() == 0);
        check(q.control("previous", 104) == Step.POSITION && q.index() == 0 && q.paused());
        check(q.control("next", 105) == Step.POSITION && q.index() == 1);
        check(q.control("resume", 106) == Step.SPEAK && !q.paused());
        String old = q.utterance();
        check(q.control("next", 107) == Step.SPEAK && q.index() == 2);
        check(q.start(old, 108) == Step.IGNORE && q.completed(old, 109) == Step.IGNORE);
        check(q.control("next", 110) == Step.SPEAK && q.index() == 2);
        check(q.control("previous", 111) == Step.SPEAK && q.index() == 1);
        check(q.control("unknown", 112) == Step.IGNORE);
    }

    private static void deadlines() {
        SpeechQueue q = book();
        check(q.nextCheck() == 15_100 && q.poll(15_100) == Step.VOICE);
        q = book();
        q.ready(200);
        check(q.poll(20_200) == Step.PLAY && q.poll(20_201) == Step.IGNORE);
        q = book();
        q.ready(200);
        q.start(q.utterance(), 250);
        check(q.poll(300_250) == Step.PLAY);
        q = book();
        q.ready(200);
        q.control("pause", 300);
        check(q.timer(400, 7_200_000) == Step.WAIT && q.nextCheck() == 7_200_400);
        check(q.poll(700_000) == Step.WAIT && q.control("resume", 7_200_400) == Step.SLEPT);
        check(q.control("resume", 7_200_401) == Step.IGNORE);

        q = book();
        q.ready(200);
        q.control("pause", 300);
        q.timer(400, 1_000);
        q.timer(500, 0);
        check(q.poll(1_400) == Step.WAIT && q.poll(600_500) == Step.INTERRUPTED);
        q = book();
        q.ready(200);
        q.start(q.utterance(), 201);
        q.timer(300, 500);
        check(q.completed(q.utterance(), 800) == Step.SLEPT && q.index() == 1);

        q = book();
        q.ready(200);
        check(q.completed(q.utterance(), 210) == Step.PLAY);
        q = book();
        q.ready(200);
        check(q.failed(q.utterance(), true) == Step.INTERRUPTED);
        q = book();
        q.ready(200);
        check(q.failed(q.utterance(), false) == Step.PLAY);
    }

    public static void main(String[] args) {
        bounds();
        callbackOrder();
        resume();
        transport();
        deadlines();
    }
}
