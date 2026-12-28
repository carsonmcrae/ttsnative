// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Accept only a complete, bounded sequence of PDF text pages.
 * Scope: Count output in UTF-16 units just like the phone reader. Preserve the original PDF page numbers.
 * Does NOT belong: Parsing PDF bytes, file selection or storage.
 */

package com.ttsnative.reader;

import java.nio.ByteBuffer;

final class PdfPages {
    static final int MAX_BYTES = 4_000_000, MAX_CHARS = 500_000, MAX_PAGES = 500;
    static final int MAX_BUFFER = Integer.BYTES * (MAX_PAGES + 1) + Character.BYTES * MAX_CHARS;
    static final int INVALID = -1, PROTECTED = -2, TOO_LARGE = -3, NO_TEXT = -4, UNAVAILABLE = -5, TIMEOUT = -6;

    static final class Failure extends Exception {
        final int reason;
        Failure(int reason) { this.reason = reason; }
    }

    // A renderer can recover text from a damaged prefix. Refuse a truncated file before
    // starting it. Also reject PDFs declaring encryption even when they accept an empty password.
    static void checkEnvelope(byte[] bytes) throws Failure {
        if (bytes.length > MAX_BYTES) throw new Failure(TOO_LARGE);
        String raw = new String(bytes, java.nio.charset.StandardCharsets.ISO_8859_1);
        if (!raw.startsWith("%PDF-") || !raw.trim().endsWith("%%EOF")) throw new Failure(INVALID);
        if (raw.contains("/Encrypt")) throw new Failure(PROTECTED);
    }

    private final StringBuilder text = new StringBuilder();
    private final int[] offsets;
    private int pages, consumed;
    private boolean readable;

    PdfPages(int count) throws Failure {
        if (count < 1) throw new Failure(INVALID);
        if (count > MAX_PAGES) throw new Failure(TOO_LARGE);
        offsets = new int[count];
        java.util.Arrays.fill(offsets, -1);
    }

    void add(String block) throws Failure {
        if (pages >= offsets.length || block == null || block.indexOf('\0') >= 0) throw new Failure(INVALID);
        if (block.length() > MAX_CHARS - consumed) throw new Failure(TOO_LARGE);
        consumed += block.length();
        String part = block.strip();
        if (part.codePoints().allMatch(c -> Character.isSpaceChar(c) || Character.isWhitespace(c)
                || Character.isISOControl(c) || Character.getType(c) == Character.FORMAT)) return;
        String separator = readable ? "\n" : text.length() == 0 ? "" : "\n\n";
        if (text.length() + part.length() + separator.length() > MAX_CHARS) throw new Failure(TOO_LARGE);
        text.append(separator);
        if (!readable) offsets[pages] = text.length();
        text.append(part);
        readable = true;
    }

    void endPage() throws Failure {
        if (pages >= offsets.length) throw new Failure(INVALID);
        readable = false;
        pages++;
    }

    String finish() throws Failure {
        if (pages != offsets.length) throw new Failure(INVALID);
        if (text.length() == 0) throw new Failure(NO_TEXT);
        return text.toString();
    }

    // Fixed-size shared memory avoids Binder's transaction limit. Offsets count UTF-16 units
    // in the returned text. A page without readable text keeps its slot with a -1 sentinel.
    int writeTo(ByteBuffer buffer) throws Failure {
        String value = finish();
        buffer.putInt(offsets.length);
        for (int offset : offsets) buffer.putInt(offset);
        buffer.asCharBuffer().put(value);
        return value.length();
    }

    static final class Document {
        final String text;
        final int[] pageOffsets;
        private Document(String text, int[] pageOffsets) {
            this.text = text;
            this.pageOffsets = pageOffsets;
        }
    }

    static Document readFrom(ByteBuffer buffer, int size) throws Failure {
        if (size < 1 || size > MAX_CHARS || buffer.remaining() < Integer.BYTES) throw new Failure(INVALID);
        int count = buffer.getInt();
        if (count < 1 || count > MAX_PAGES || buffer.remaining() < count * Integer.BYTES + size * Character.BYTES)
            throw new Failure(INVALID);
        int[] offsets = new int[count];
        int previous = -1;
        for (int i = 0; i < count; i++) {
            int offset = offsets[i] = buffer.getInt();
            if (offset == -1) continue;
            if (offset <= previous || offset >= size || (previous == -1 && offset != 0)) throw new Failure(INVALID);
            previous = offset;
        }
        char[] value = new char[size];
        buffer.asCharBuffer().get(value);
        String text = new String(value);
        if (previous == -1 || text.isBlank() || text.indexOf(0) >= 0) throw new Failure(INVALID);
        return new Document(text, offsets);
    }
}
