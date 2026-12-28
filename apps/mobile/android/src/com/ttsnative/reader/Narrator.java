// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Send speech only to a system engine advertising a local voice.
 * Scope: Selection and callbacks from Android TextToSpeech.
 * Does NOT belong: Importing files or storing access to paid features.
 */

package com.ttsnative.reader;

import android.speech.tts.*;
import android.os.Bundle;
import java.util.*;
import org.json.*;

final class Narrator {
    private final ReaderActivity host;
    private TextToSpeech engine;
    private final Map<String,Voice> voices = new LinkedHashMap<>();
    private int generation, serial, replyId;
    private String active;

    Narrator(ReaderActivity host) { this.host = host; }

    static List<Voice> localVoices(TextToSpeech engine) {
        Set<Voice> available = engine.getVoices();
        List<Voice> ordered = new ArrayList<>();
        if (available == null) throw new IllegalStateException();
        for (Voice voice : available) {
            if (!voice.isNetworkConnectionRequired()
                    && !voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))
                ordered.add(voice);
        }
        ordered.sort(Comparator.comparing((Voice v) -> !v.getLocale().getLanguage().equals(Locale.getDefault().getLanguage()))
                .thenComparing(Voice::getName));
        return ordered;
    }

    void start() {
        close();
        final int token = generation;
        engine = new TextToSpeech(host, status -> host.runOnUiThread(() -> {
            if (token != generation) return;
            if (status != TextToSpeech.SUCCESS || engine == null) {
                host.error("VOICE");
                return;
            }
            engine.setOnUtteranceProgressListener(new Listener());
            JSONArray options = new JSONArray();
            try {
                for (Voice v : localVoices(engine)) {
                    voices.put(v.getName(),v);
                    options.put(new JSONObject().put("id",v.getName())
                            .put("name",v.getLocale().getDisplayName()+" · "+v.getName()));
                }
                host.reply(ReaderActivity.event("voices").put("voices",options));
            } catch (JSONException | RuntimeException e) { host.error("VOICE"); }
        }));
    }

    void read(JSONObject request) throws JSONException {
        int id = request.getInt("id");
        String key = request.getString("voice");
        Voice voice = key.isEmpty() && !voices.isEmpty() ? voices.values().iterator().next() : voices.get(key);
        String text = request.getString("text");
        double rate = request.getDouble("rate");
        active = Integer.toString(++serial);
        replyId = id;
        try {
            if (engine != null && voice != null && !text.isEmpty() && text.length() <= 650
                    && rate >= 0.5 && rate <= 2 && engine.setVoice(voice) == TextToSpeech.SUCCESS
                    && voice.equals(engine.getVoice()) && engine.setSpeechRate((float) rate) == TextToSpeech.SUCCESS
                    && engine.speak(text,TextToSpeech.QUEUE_FLUSH,new Bundle(),active) == TextToSpeech.SUCCESS)
                return;
        } catch (RuntimeException unavailable) { /* The selected engine may have been removed. */ }
        active = null;
        host.reply(ReaderActivity.event("error").put("id",id).put("code","PLAY"));
    }

    void stop() {
        active = null;
        if (engine != null) PlaybackService.safely(engine::stop);
    }

    void close() {
        generation++;
        stop();
        if (engine != null) PlaybackService.safely(engine::shutdown);
        engine = null;
        voices.clear();
    }

    private final class Listener extends UtteranceProgressListener {
        void signal(String event, String token) {
            host.runOnUiThread(() -> {
                // A foreground stop can deliver a late callback after a queue took over.
                if (active == null || !active.equals(token)) return;
                if (!"started".equals(event)) active = null;
                try {
                    host.reply(ReaderActivity.event(event).put("id",replyId).put("code","PLAY"));
                } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
            });
        }
        @Override public void onStart(String id) { signal("started",id); }
        @Override public void onDone(String id) { signal("done",id); }
        @Override public void onError(String id) { signal("error",id); }
        @Override public void onStop(String id,boolean interrupted) { signal("interrupted",id); }
    }
}
