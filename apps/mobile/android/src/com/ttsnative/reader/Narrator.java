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
    private int generation;

    Narrator(ReaderActivity host) { this.host = host; }

    void start() {
        close();
        final int token = generation;
        engine = new TextToSpeech(host, status -> host.runOnUiThread(() -> {
            if (token != generation) return;
            if (status != TextToSpeech.SUCCESS || engine.getVoices() == null) {
                host.error("VOICE");
                return;
            }
            engine.setOnUtteranceProgressListener(new Listener());
            JSONArray options = new JSONArray();
            List<Voice> ordered = new ArrayList<>(engine.getVoices());
            ordered.sort(Comparator.comparing((Voice v) -> !v.getLocale().getLanguage().equals(Locale.getDefault().getLanguage()))
                    .thenComparing(Voice::getName));
            try {
                for (Voice v : ordered) {
                    if (v.isNetworkConnectionRequired()
                            || v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                    voices.put(v.getName(),v);
                    options.put(new JSONObject().put("id",v.getName())
                            .put("name",v.getLocale().getDisplayName()+" · "+v.getName()));
                }
                host.reply(ReaderActivity.event("voices").put("voices",options));
            } catch (JSONException e) { host.error("VOICE"); }
        }));
    }

    void read(JSONObject request) throws JSONException {
        int id = request.getInt("id");
        String key = request.getString("voice");
        Voice voice = key.isEmpty() && !voices.isEmpty() ? voices.values().iterator().next() : voices.get(key);
        String text = request.getString("text");
        double rate = request.getDouble("rate");
        if (engine == null || voice == null || text.isEmpty() || text.length() > 650
                || !(rate >= 0.5 && rate <= 2)
                || engine.setVoice(voice) != TextToSpeech.SUCCESS
                || engine.setSpeechRate((float) rate) != TextToSpeech.SUCCESS
                || engine.speak(text,TextToSpeech.QUEUE_FLUSH,new Bundle(),Integer.toString(id)) != TextToSpeech.SUCCESS) {
            host.reply(ReaderActivity.event("error").put("id",id).put("code","PLAY"));
        }
    }

    void stop() { if (engine != null) engine.stop(); }
    void close() {
        generation++;
        stop();
        if (engine != null) engine.shutdown();
        engine = null;
        voices.clear();
    }

    private final class Listener extends UtteranceProgressListener {
        void signal(String event,String id) {
            try {
                host.reply(ReaderActivity.event(event).put("id",Integer.parseInt(id)).put("code","PLAY"));
            } catch (JSONException | NumberFormatException ignored) { host.error("PLAY"); }
        }
        @Override public void onStart(String id) { signal("started",id); }
        @Override public void onDone(String id) { signal("done",id); }
        @Override public void onError(String id) { signal("error",id); }
        @Override public void onStop(String id,boolean interrupted) { signal("interrupted",id); }
    }
}
