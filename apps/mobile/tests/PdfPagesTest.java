// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the same bounded PDF accumulator used in the isolated Android service.
 * Scope: Input envelope, missing pages, ordered output, raw characters and separators.
 * Does NOT belong: Substituting for PdfRenderer device tests.
 */

package com.ttsnative.reader;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

public final class PdfPagesTest {
    private interface Attempt { void run() throws PdfPages.Failure; }

    private static void rejects(int reason, Attempt work) {
        try {
            work.run();
            throw new AssertionError("An invalid PDF was accepted.");
        } catch (PdfPages.Failure failure) {
            if (failure.reason != reason) throw new AssertionError("Unexpected PDF failure", failure);
        }
    }

    public static void main(String[] args) throws Exception {
        PdfPages.checkEnvelope("%PDF-1.7\n%%EOF\n".getBytes(StandardCharsets.US_ASCII));
        rejects(PdfPages.INVALID, () -> PdfPages.checkEnvelope("%PDF-1.7".getBytes(StandardCharsets.US_ASCII)));
        rejects(PdfPages.PROTECTED, () -> PdfPages.checkEnvelope(
                "%PDF-1.7\ntrailer <</Encrypt 2 0 R>>\n%%EOF".getBytes(StandardCharsets.US_ASCII)));
        rejects(PdfPages.TOO_LARGE, () -> PdfPages.checkEnvelope(new byte[PdfPages.MAX_BYTES + 1]));
        rejects(PdfPages.INVALID, () -> new PdfPages(0));
        rejects(PdfPages.TOO_LARGE, () -> new PdfPages(501));

        PdfPages pages = new PdfPages(5);
        pages.endPage();
        pages.add(" First line ");
        pages.add("Next line");
        pages.endPage();
        rejects(PdfPages.INVALID, pages::finish);
        pages.add(" \n \u00a0\u200b");
        pages.endPage();
        rejects(PdfPages.INVALID, () -> pages.add("hidden\0text"));
        pages.add("Final page");
        pages.endPage();
        pages.endPage();
        if (!"First line\nNext line\n\nFinal page".equals(pages.finish()))
            throw new AssertionError("PDF reading order or paragraph boundaries changed.");

        ByteBuffer result = ByteBuffer.allocate(PdfPages.MAX_BUFFER);
        int size = pages.writeTo(result);
        PdfPages.Document copy = PdfPages.readFrom(result.rewind(), size);
        if (!copy.text.equals(pages.finish()) || !Arrays.equals(copy.pageOffsets, new int[]{-1, 0, -1, 22, -1}))
            throw new AssertionError("Lost original page positions around a cover or image-only page.");
        rejects(PdfPages.INVALID, pages::endPage);
        rejects(PdfPages.INVALID, () -> pages.add("extra"));
        rejects(PdfPages.INVALID, () -> PdfPages.readFrom(result.rewind(), size + PdfPages.MAX_CHARS));
        result.putInt(4 * Integer.BYTES, 0);
        rejects(PdfPages.INVALID, () -> PdfPages.readFrom(result.rewind(), size));
        result.putInt(0, PdfPages.MAX_PAGES + 1);
        rejects(PdfPages.INVALID, () -> PdfPages.readFrom(result.rewind(), size));

        PdfPages scans = new PdfPages(2);
        scans.endPage();
        scans.add("\n\u00a0\u200b");
        scans.endPage();
        rejects(PdfPages.NO_TEXT, () -> scans.writeTo(result.rewind()));

        PdfPages exact = new PdfPages(PdfPages.MAX_PAGES);
        for (int i = 1; i < PdfPages.MAX_PAGES; i++) exact.endPage();
        exact.add("x".repeat(PdfPages.MAX_CHARS));
        exact.endPage();
        if (exact.finish().length() != PdfPages.MAX_CHARS) throw new AssertionError("Truncated the last page.");
        int full = exact.writeTo(result.clear());
        if (PdfPages.readFrom(result.rewind(), full).pageOffsets[PdfPages.MAX_PAGES - 1] != 0)
            throw new AssertionError("The last page was lost at the maximum limit.");
        PdfPages over = new PdfPages(2);
        over.add("A");
        over.endPage();
        rejects(PdfPages.TOO_LARGE, () -> over.add("x".repeat(PdfPages.MAX_CHARS - 1)));
        rejects(PdfPages.TOO_LARGE, () -> new PdfPages(1).add(" ".repeat(PdfPages.MAX_CHARS + 1)));
    }
}
