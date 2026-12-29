// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Run the offline Android edition in a private WebView.
 * Scope: Only allow packaged assets and a small message vocabulary from the trusted page.
 * Does NOT belong: Network or desktop connectivity and handling payment data.
 */

package com.ttsnative.reader;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.view.WindowInsets;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class ReaderActivity extends Activity {
    static final String HOME = "https://reader.invalid/index.html";
    private WebView web;
    private Narrator narrator;
    private PhoneStore store;
    private final ExecutorService files = Executors.newSingleThreadExecutor();
    private static final int OPEN = 11, SAVE = 12;
    private File copy;
    private JSONObject pendingResult;
    private boolean ready, visible;
    private String replyChannel;
    private JSONObject hiddenPlayback;
    private int importId;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        String name = state == null ? null : state.getString("pendingExport");
        if (name != null && name.matches("reader-[0-9]+[.]tmp")) copy = new File(getCacheDir(),name);
        web = new WebView(this);
        narrator = new Narrator(this);
        store = new PhoneStore(this);
        web.setOnApplyWindowInsetsListener((view, insets) -> {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return insets;
        });
        WebSettings s = web.getSettings();
        s.setBlockNetworkLoads(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setDomStorageEnabled(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setJavaScriptEnabled(true);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri url = r.getUrl();
                String resource = url.getLastPathSegment();
                if (resource != null && url.toString().equals("https://reader.invalid/" + resource)
                        && r.getMethod().equals("GET")) {
                    String type = null;
                    switch (resource) {
                        case "index.html": type = "text/html"; break;
                        case "reader.css": type = "text/css"; break;
                        case "reader.js": type = "application/javascript"; break;
                        default: break;
                    }
                    if (type != null) {
                        try {
                            return new WebResourceResponse(type, "UTF-8", getAssets().open(resource));
                        } catch (IOException ignored) { /* Deny instead of loading from the network. */ }
                    }
                }
                return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden",null,null);
            }
        });
        web.addJavascriptInterface(new LocalReader(), "ReaderDevice");
        setContentView(web);
        web.loadUrl(HOME);
    }

    private final class LocalReader {
        @JavascriptInterface public void send(String raw) {
            if (raw == null || raw.length() > 6000000) return;
            runOnUiThread(() -> {
                if (isDestroyed() || !HOME.equals(web.getUrl())) return;
                try {
                    JSONObject request = new JSONObject(raw);
                    switch (request.getString("action")) {
                        case "init":
                            String channel = request.getString("channel");
                            if (!channel.matches("[0-9a-f]{32}")) return;
                            replyChannel = channel;
                            ready = true;
                            narrator.start();
                            store.request("refresh", "");
                            if (pendingResult != null) {
                                reply(pendingResult);
                                pendingResult = null;
                            }
                            break;
                        case "refresh": case "restore": case "purchase": case "manage":
                            store.request(request.getString("action"), request.optString("plan"));
                            break;
                        case "queue":
                            narrator.stop();
                            PlaybackLink.begin(ReaderActivity.this, request, visible);
                            break;
                        case "transport": case "timer":
                            PlaybackLink.request(ReaderActivity.this, request);
                            break;
                        case "speak":
                            PlaybackLink.stop(ReaderActivity.this);
                            if (visible) narrator.read(request);
                            else reply(event("interrupted").put("id", request.getInt("id")));
                            break;
                        case "stop":
                            PlaybackLink.stop(ReaderActivity.this);
                            narrator.stop();
                            break;
                        case "import":
                            importId = request.getInt("importId");
                            Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")
                                .addCategory(Intent.CATEGORY_OPENABLE)
                                .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"text/*","application/json","application/pdf"});
                            startActivityForResult(open, OPEN);
                            break;
                        case "share":
                            chooseDestination(request.getString("text"), request.optBoolean("plainText"));
                            break;
                        default: break;
                    }
                } catch (JSONException | android.content.ActivityNotFoundException e) { error("FILE"); }
            });
        }
    }

    // Keep text out of Android's saved-state parcel. A picker can outlive its Activity.
    @Override protected void onSaveInstanceState(Bundle state) {
        if (copy != null) state.putString("pendingExport",copy.getName());
        super.onSaveInstanceState(state);
    }

    private void chooseDestination(String text, boolean plainText) {
        if (copy != null) { error("FILE"); return; }
        files.execute(() -> {
            File temp = null;
            try {
                byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
                if (bytes.length > 4000000) throw new IOException();
                temp = File.createTempFile("reader-", ".tmp", getCacheDir());
                java.nio.file.Files.write(temp.toPath(),bytes);
                File prepared = temp;
                runOnUiThread(() -> openDestination(prepared, plainText));
            } catch (IOException | RuntimeException failure) {
                discardTemporary(temp);
                error("FILE");
            }
        });
    }

    private void openDestination(File prepared, boolean plainText) {
        if (isDestroyed() || isFinishing()) { discardTemporary(prepared); return; }
        copy = prepared;
        try {
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .setType(plainText ? "text/plain" : "application/json").addCategory(Intent.CATEGORY_OPENABLE)
                    .putExtra(Intent.EXTRA_TITLE, plainText ? "TTSNative.txt" : "TTSNative-reader.json"), SAVE);
        } catch (android.content.ActivityNotFoundException failure) {
            copy = null;
            discardTemporary(prepared);
            error("FILE");
        }
    }

    private static void discardTemporary(File file) {
        if (file != null && !file.delete() && file.exists()) file.deleteOnExit();
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code,result,data);
        if (code != OPEN && code != SAVE) return;
        File export = code == SAVE ? copy : null;
        if (code == SAVE) copy = null;
        if (result != RESULT_OK || data == null || data.getData() == null) {
            discardTemporary(export);
            reply(event("cancelled"));
            return;
        }
        final Uri uri = data.getData();
        if (!"content".equals(uri.getScheme())) { discardTemporary(export); error("FILE"); return; }
        if (code == OPEN) {
            int attempt = importId;
            reply(event("importing"));
            files.execute(() -> reply(DocumentImport.read(this, uri, attempt)));
            return;
        }
        files.execute(() -> {
            try {
                if (export == null || !export.isFile()) throw new IOException();
                try (OutputStream out = getContentResolver().openOutputStream(uri,"wt")) {
                    if (out == null) throw new IOException();
                    java.nio.file.Files.copy(export.toPath(),out);
                }
                reply(event("shared"));
            } catch (IOException | RuntimeException failure) { error("FILE"); }
            finally { discardTemporary(export); }
        });
    }

    static JSONObject event(String name) {
        try { return new JSONObject().put("event", name); }
        catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }

    void error(String code) {
        try { reply(event("error").put("code",code)); }
        catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }

    void reply(JSONObject value) {
        runOnUiThread(() -> {
            if (!ready) { pendingResult = value; return; }
            if (!isDestroyed() && HOME.equals(web.getUrl())) {
                // Document contents are data. Never splice the payload into executable source.
                web.postWebMessage(new WebMessage(replyChannel + ":" + value.toString()),
                    Uri.parse("https://reader.invalid"));
            }
        });
    }

    void playbackReply(JSONObject value) {
        if (visible) reply(value);
        else hiddenPlayback = value;
    }

    @Override protected void onPause() {
        visible = false;
        if (!PlaybackLink.running(this)) narrator.stop();
        if (ready) reply(event("background"));
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        visible = true;
        if (ready) reply(event("foreground"));
        if (PlaybackLink.running(this)) PlaybackLink.foreground(this);
        else if (hiddenPlayback != null) reply(hiddenPlayback);
        hiddenPlayback = null;
    }

    @Override protected void onDestroy() {
        PlaybackLink.stop(this);
        store.close();
        narrator.close();
        files.shutdownNow();
        web.removeJavascriptInterface("ReaderDevice");
        web.destroy();
        super.onDestroy();
    }
}
