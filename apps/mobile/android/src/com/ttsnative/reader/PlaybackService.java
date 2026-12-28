// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Read an opted-in book with Android speech even while the reader window is hidden.
 * Scope: Start foreground playback, select an installed voice and advance only on engine callbacks.
 * Does NOT belong: Web rendering, remote voices, persisting the text or restoring playback on boot.
 */

package com.ttsnative.reader;

import android.app.Service;
import android.content.Intent;
import android.os.*;
import android.speech.tts.*;
import com.ttsnative.reader.SpeechQueue.Step;
import java.util.List;

public final class PlaybackService extends Service {
    private final Handler main = new Handler(Looper.getMainLooper());
    private PlaybackLink link;
    private PlaybackControls controls;
    private TextToSpeech engine;

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String key = intent == null ? null : intent.getIdentifier();
        String action = intent == null ? null : intent.getAction();
        if (PlaybackLink.START.equals(action) && link == null) {
            link = PlaybackLink.claim(key, this);
            if (link != null) launch(link);
        } else if (link != null && link.key.equals(key) && action != null) {
            link.control(action);
        }
        // Ignore stale starts and notification taps after a stop or process death.
        if (link == null) stopSelfResult(startId);
        return START_NOT_STICKY;
    }

    private void launch(PlaybackLink session) {
        try {
            controls = new PlaybackControls(this, session);
            controls.begin();
        } catch (RuntimeException unavailable) {
            session.end(Step.PLAY);
            return;
        }
        try {
            engine = new TextToSpeech(this, status -> main.post(() -> initialized(session, status)));
        } catch (RuntimeException failure) {
            session.end(Step.VOICE);
        }
    }

    private void initialized(PlaybackLink session, int status) {
        if (session != link) return;
        try {
            if (status != TextToSpeech.SUCCESS) throw new IllegalStateException();
            SpeechQueue queue = session.queue;
            List<Voice> voices = Narrator.localVoices(engine);
            Voice selected = null;
            for (Voice voice : voices) {
                if (queue.voice.isEmpty() || queue.voice.equals(voice.getName())) {
                    selected = voice;
                    break;
                }
            }
            if (selected == null || engine.setVoice(selected) != TextToSpeech.SUCCESS
                    || !selected.equals(engine.getVoice())
                    || engine.setSpeechRate(queue.rate) != TextToSpeech.SUCCESS
                    || engine.setAudioAttributes(PlaybackControls.SPEECH) != TextToSpeech.SUCCESS
                    || engine.setOnUtteranceProgressListener(new Progress(session)) != TextToSpeech.SUCCESS)
                throw new IllegalStateException();
            session.dispatch(queue.ready(PlaybackLink.now()));
        } catch (RuntimeException failure) {
            session.end(Step.VOICE);
        }
    }

    void speak() {
        SpeechQueue queue = link.queue;
        controls.focus();
        controls.publish();
        if (engine.speak(queue.text(), TextToSpeech.QUEUE_FLUSH, new Bundle(), queue.utterance())
                != TextToSpeech.SUCCESS) link.end(Step.PLAY);
    }

    void update() {
        if (link.queue.paused()) {
            if (engine != null && controls.focused() && engine.stop() != TextToSpeech.SUCCESS)
                throw new IllegalStateException();
            controls.abandon();
        }
        controls.publish();
    }

    // Invalidate the session first. Stops and shutdown can cause delayed engine callbacks.
    void release() {
        link = null;
        if (engine != null) {
            safely(engine::stop);
            safely(engine::shutdown);
            engine = null;
        }
        if (controls != null) {
            controls.close();
            controls = null;
        }
        safely(() -> stopForeground(STOP_FOREGROUND_REMOVE));
        stopSelf();
    }

    static void safely(Runnable cleanup) {
        try { cleanup.run(); }
        catch (RuntimeException unavailable) { /* Keep releasing independent platform resources. */ }
    }

    @Override public void onDestroy() {
        if (link != null) link.end(Step.INTERRUPTED);
        main.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    private final class Progress extends UtteranceProgressListener {
        private final PlaybackLink session;
        Progress(PlaybackLink session) { this.session = session; }
        private void deliver(Runnable action) {
            main.post(() -> {
                if (session != link) return;
                // Handler delays use uptime. Check elapsed time again after suspend.
                Step due = session.queue.poll(PlaybackLink.now());
                if (due == Step.WAIT) action.run();
                else session.dispatch(due);
            });
        }
        @Override public void onStart(String token) {
            deliver(() -> session.dispatch(session.queue.start(token, PlaybackLink.now())));
        }
        @Override public void onRangeStart(String token, int start, int end, int frame) {
            deliver(() -> session.queue.range(token, start, end));
        }
        @Override public void onDone(String token) {
            deliver(() -> session.dispatch(session.queue.completed(token, PlaybackLink.now())));
        }
        @Override public void onError(String token, int code) { onError(token); }
        @Override public void onError(String token) {
            deliver(() -> session.dispatch(session.queue.failed(token, false)));
        }
        @Override public void onStop(String token, boolean interrupted) {
            deliver(() -> session.dispatch(session.queue.failed(token, true)));
        }
    }
}
