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
    private final ExecutorService files = Executors.newSingleThreadExecutor();
    private static final int OPEN = 11, SAVE = 12;
    private String copy;
    private boolean ready;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        narrator = new Narrator(this);
        web.setOnApplyWindowInsetsListener((view, insets) -> {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return insets;
        });
        WebSettings s = web.getSettings();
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
                            ready = true;
                            narrator.start();
                            refresh();
                            break;
                        case "refresh": refresh(); break;
                        case "restore": case "purchase": case "manage": error("BILLING"); break;
                        case "speak": narrator.read(request); break;
                        case "stop": narrator.stop(); break;
                        case "import":
                            Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")
                                .addCategory(Intent.CATEGORY_OPENABLE)
                                .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"text/*","application/json"});
                            startActivityForResult(open, OPEN);
                            break;
                        case "share":
                            copy = request.getString("text");
                            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                                    .setType("application/json").addCategory(Intent.CATEGORY_OPENABLE)
                                    .putExtra(Intent.EXTRA_TITLE, "TTSNative-reader.json"), SAVE);
                            break;
                        default: break;
                    }
                } catch (JSONException | android.content.ActivityNotFoundException e) { error("FILE"); }
            });
        }
    }

    private void refresh() throws JSONException {
        reply(event("store").put("store", new JSONObject().put("active",false).put("prices",new JSONObject())));
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code,result,data);
        if (code != OPEN && code != SAVE) return;
        String export = copy;
        copy = null;
        if (result != RESULT_OK || data == null || data.getData() == null) {
            reply(event("cancelled"));
            return;
        }
        final Uri uri = data.getData();
        if (!"content".equals(uri.getScheme())) { error("FILE"); return; }
        files.execute(() -> {
            try {
                if (code == SAVE) {
                    if (export == null) throw new IOException();
                    try (OutputStream out = getContentResolver().openOutputStream(uri,"wt")) {
                        if (out == null) throw new IOException();
                        out.write(export.getBytes(StandardCharsets.UTF_8));
                    }
                    reply(event("shared"));
                } else {
                    String text = readLocal(uri);
                    String name = "application/json".equals(getContentResolver().getType(uri))
                        || text.startsWith("{\"format\":\"ttsnative-reader/1\"") ? "Reader.json" : "";
                    reply(event("file").put("name",name).put("text",text));
                }
            } catch (IOException | JSONException | RuntimeException failure) { error("FILE"); }
        });
    }

    private String readLocal(Uri uri) throws IOException {
        try (InputStream stream = getContentResolver().openInputStream(uri)) {
            if (stream == null) throw new IOException();
            byte[] buffer = new byte[8192];
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            int n;
            while ((n = stream.read(buffer)) != -1) {
                if (out.size() + n > 4000000) throw new IOException();
                out.write(buffer,0,n);
            }
            return StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(out.toByteArray())).toString();
        }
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
            if (!isDestroyed() && HOME.equals(web.getUrl())) {
                String json = JSONObject.quote(value.toString());
                web.evaluateJavascript("window.readerReply?.(JSON.parse(" + json + "))", null);
            }
        });
    }

    @Override protected void onPause() {
        narrator.stop();
        if (ready) reply(event("background"));
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (ready) reply(event("foreground"));
    }

    @Override protected void onDestroy() {
        narrator.close();
        files.shutdownNow();
        web.removeJavascriptInterface("ReaderDevice");
        web.destroy();
        super.onDestroy();
    }
}
