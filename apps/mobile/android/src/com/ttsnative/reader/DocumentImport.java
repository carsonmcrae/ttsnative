// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Open only the file selected in Android's system document picker.
 * Scope: Bounded stream reads, strict text decoding, PDF routing and recoverable errors.
 * Does NOT belong: Permission persistence, rendering documents or writing the library.
 */

package com.ttsnative.reader;

import android.content.Context;
import android.net.Uri;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.json.*;

final class DocumentImport {
    private DocumentImport() {}

    static byte[] readBytes(InputStream input) throws IOException, PdfPages.Failure {
        if (input == null) throw new IOException();
        byte[] buffer = new byte[8192];
        ByteArrayOutputStream result = new ByteArrayOutputStream();
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (count == 0 || Thread.currentThread().isInterrupted()) throw new IOException();
            if (count > PdfPages.MAX_BYTES - result.size()) throw new PdfPages.Failure(PdfPages.TOO_LARGE);
            result.write(buffer, 0, count);
        }
        return result.toByteArray();
    }

    static JSONObject read(Context context, Uri uri, int attempt) {
        try (InputStream stream = context.getContentResolver().openInputStream(uri)) {
            byte[] bytes = readBytes(stream);
            String type = context.getContentResolver().getType(uri);
            String path = uri.getLastPathSegment();
            boolean pdf = "application/pdf".equals(type) || (path != null && path.toLowerCase(Locale.ROOT).endsWith(".pdf"));
            boolean signature = bytes.length >= 5 && new String(bytes, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-");
            JSONObject file = ReaderActivity.event("file");
            if (attempt != 0) file.put("importId", attempt);
            if (pdf || signature) {
                if (!signature) throw new PdfPages.Failure(PdfPages.INVALID);
                PdfPages.checkEnvelope(bytes);
                PdfPages.Document document = PdfImport.extract(context, bytes);
                return file.put("name", "").put("pdf", true).put("text", document.text)
                        .put("pageOffsets", new JSONArray(document.pageOffsets));
            }
            String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
            String name = "application/json".equals(type) || text.startsWith("{\"format\":\"ttsnative-reader/1\"")
                    ? "Reader.json" : "";
            return file.put("name", name).put("text", text);
        } catch (PdfPages.Failure failure) {
            switch (failure.reason) {
                case PdfPages.PROTECTED: return failure(attempt, "PDF_PROTECTED");
                case PdfPages.NO_TEXT: return failure(attempt, "PDF_NO_TEXT");
                case PdfPages.TOO_LARGE: return failure(attempt, "FILE_LIMIT");
                case PdfPages.UNAVAILABLE: return failure(attempt, "PDF_UNAVAILABLE");
                case PdfPages.TIMEOUT: return failure(attempt, "PDF_TIMEOUT");
                default: return failure(attempt, "PDF_INVALID");
            }
        } catch (IOException | JSONException | RuntimeException failure) {
            return failure(attempt, "FILE");
        }
    }

    private static JSONObject failure(int attempt, String code) {
        try {
            JSONObject message = ReaderActivity.event("error").put("code", code);
            return attempt == 0 ? message : message.put("importId", attempt);
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }
}
