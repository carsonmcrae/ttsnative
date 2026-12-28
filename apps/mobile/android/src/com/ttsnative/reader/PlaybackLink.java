// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Hand off one reader queue to a same-process foreground service.
 * Scope: Validate bridge requests, route callbacks on the main thread and expire stalled playback.
 * Does NOT belong: Passing book contents through Binder, writing a queue to disk or starting from boot.
 */

package com.ttsnative.reader;

import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.lang.ref.WeakReference;
import java.util.UUID;
import org.json.*;
import com.ttsnative.reader.SpeechQueue.Step;

final class PlaybackLink {
    static final String START = "com.ttsnative.reader.PLAY_QUEUE";
    // The posted startup deadline retains the handoff until the service claims it.
    // Do not let a process-wide lookup own the reader Activity or its contents.
    private static WeakReference<PlaybackLink> registry = new WeakReference<>(null);
    final String key = UUID.randomUUID().toString();
    final SpeechQueue queue;
    private final ReaderActivity host;
    private PlaybackService service;
    private JSONObject lastPosition;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable check = () -> dispatch(queueState());

    private PlaybackLink(ReaderActivity host, SpeechQueue queue) {
        this.host = host;
        this.queue = queue;
    }

    static long now() { return SystemClock.elapsedRealtime(); }
    private Step queueState() { return queue.poll(now()); }

    private static long integer(JSONObject request, String name) throws JSONException {
        Object number = request.get(name);
        if (!(number instanceof Number n) || n.doubleValue() != n.longValue()) throw new JSONException("number");
        return n.longValue();
    }

    private static SpeechQueue parse(JSONObject request, long id) throws JSONException {
        JSONArray rows = request.getJSONArray("passages");
        if (rows.length() > SpeechQueue.MAX_PASSAGES) throw new IllegalArgumentException();
        String[] text = new String[rows.length()];
        for (int i = 0; i < text.length; i++) {
            if (!(rows.get(i) instanceof String passage)) throw new IllegalArgumentException();
            text[i] = passage;
        }
        if (!(request.get("rate") instanceof Number rate) || !(request.get("voice") instanceof String voice))
            throw new IllegalArgumentException();
        return new SpeechQueue(id, text, Math.toIntExact(integer(request, "index")),
            rate.doubleValue(), voice, integer(request, "sleepMs"), now());
    }

    static void begin(ReaderActivity host, JSONObject request, boolean visible) {
        long id = request.optLong("id", -1);
        PlaybackLink link = null;
        try {
            if (!visible || host.isFinishing()) throw new IllegalStateException();
            SpeechQueue queue = parse(request, integer(request, "id"));
            PlaybackLink previous = registry.get();
            if (previous != null) previous.end(Step.INTERRUPTED);
            link = new PlaybackLink(host, queue);
            registry = new WeakReference<>(link);
            link.schedule();
            // The process-local key is the only payload. Android never marshals an entire book.
            Intent start = new Intent(host, PlaybackService.class).setAction(START).setIdentifier(link.key);
            if (host.startForegroundService(start) == null) link.end(Step.PLAY);
        } catch (JSONException | RuntimeException unavailable) {
            if (link != null) link.end(Step.PLAY);
            else host.playbackReply(message("error", id, "PLAY"));
        }
    }

    static PlaybackLink claim(String key, PlaybackService player) {
        PlaybackLink current = registry.get();
        if (current == null || !current.key.equals(key) || current.service != null) return null;
        current.service = player;
        return current;
    }

    static void request(ReaderActivity host, JSONObject request) {
        PlaybackLink link = registry.get();
        if (link == null || link.host != host || link.queue.id != request.optLong("id", -1)) return;
        try {
            if ("timer".equals(request.getString("action")))
                link.dispatch(link.queue.timer(now(), integer(request, "sleepMs")));
            else link.control(request.getString("command"));
        } catch (JSONException | RuntimeException malformed) {
            link.end(Step.PLAY);
        }
    }

    static boolean running(ReaderActivity host) {
        PlaybackLink link = registry.get();
        return link != null && link.host == host;
    }

    static void stop(ReaderActivity host) {
        PlaybackLink link = registry.get();
        if (link != null && link.host == host) link.end(Step.INTERRUPTED);
    }

    static void foreground(ReaderActivity host) {
        PlaybackLink link = registry.get();
        if (link == null || link.host != host) return;
        link.dispatch(link.queueState());
        if (link == registry.get() && link.lastPosition != null) host.playbackReply(link.lastPosition);
    }

    void control(String command) {
        if (registry.get() != this) return;
        Step step = queue.control(command, now());
        dispatch(step);
        // A headset and the visible transport may both send the same command.
        boolean duplicate = step == Step.IGNORE && ("pause".equals(command) || "resume".equals(command));
        if (registry.get() == this && (step == Step.SPEAK || (duplicate && lastPosition != null))) position();
    }

    private void schedule() {
        handler.removeCallbacks(check);
        handler.postDelayed(check, Math.max(0, queue.nextCheck() - now()));
    }

    void dispatch(Step step) {
        if (registry.get() != this || step == Step.IGNORE) return;
        try {
            switch (step) {
                case WAIT: break;
                case SPEAK: service.speak(); break;
                case POSITION:
                    if (service != null) service.update();
                    position();
                    break;
                default: end(step); return;
            }
            if (registry.get() == this) schedule();
        } catch (RuntimeException failure) {
            end(Step.PLAY);
        }
    }

    private static JSONObject message(String event, long id, String code) {
        try {
            return ReaderActivity.event(event).put("id", id).put("code", code);
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }

    private void position() {
        try {
            lastPosition = message("position", queue.id, null)
                .put("index", queue.index()).put("paused", queue.paused());
            host.playbackReply(lastPosition);
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }

    void end(Step step) {
        if (registry.get() != this) return;
        registry.clear();
        handler.removeCallbacks(check);
        queue.finish(step);
        if (service != null) {
            service.release();
            service = null;
        }
        String event = switch (step) {
            case DONE -> "done";
            case SLEPT -> "slept";
            case INTERRUPTED -> "interrupted";
            default -> "error";
        };
        // A sleeping WebView never saw the intervening positions. Send the absolute cursor
        // with the terminal event so the reader can persist the last spoken passage.
        try {
            host.playbackReply(message(event, queue.id, "error".equals(event) ? step.name() : null)
                .put("index", queue.index()));
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }
}
