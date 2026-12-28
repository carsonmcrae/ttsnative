// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep the system PDF parser separate from the phone library and WebView.
 * Scope: One isolated service instance per selected document, with two bounded descriptors.
 * Does NOT belong: Provider access, URLs, web messaging or user data persistence.
 */

package com.ttsnative.reader;

import android.app.Service;
import android.content.Intent;
import android.graphics.pdf.PdfRenderer;
import android.graphics.pdf.content.PdfPageTextContent;
import android.os.*;
import android.os.ext.SdkExtensions;
import android.system.ErrnoException;
import java.io.IOException;
import java.nio.ByteBuffer;

public final class PdfTextService extends Service {
    private boolean started;

    @Override public IBinder onBind(Intent unused) {
        return new Messenger(new Handler(getMainLooper(), message -> {
            if (started || message.replyTo == null) return true;
            started = true;
            Messenger client = message.replyTo;
            Bundle files = message.getData();
            new Thread(() -> {
                int result = read(files);
                try { client.send(Message.obtain(null, result)); }
                catch (RemoteException ignored) { /* The reader closed or abandoned this import. */ }
            }, "Local PDF text").start();
            return true;
        })).getBinder();
    }

    private int read(Bundle files) {
        if (Build.VERSION.SDK_INT < 35) return PdfPages.UNAVAILABLE;
        if (SdkExtensions.getExtensionVersion(Build.VERSION_CODES.S) < 13) return PdfPages.UNAVAILABLE;
        try (ParcelFileDescriptor source = files.getParcelable("source", ParcelFileDescriptor.class);
             SharedMemory target = files.getParcelable("output", SharedMemory.class)) {
            if (source == null || target == null || source.getStatSize() <= 0
                    || source.getStatSize() > PdfPages.MAX_BYTES || target.getSize() != PdfPages.MAX_BUFFER)
                return PdfPages.INVALID;
            // PdfRenderer owns the descriptor it receives. Closing that descriptor twice is harmless.
            try (PdfRenderer document = new PdfRenderer(source)) {
                int count = document.getPageCount();
                PdfPages pages = new PdfPages(count);
                for (int i = 0; i < count; i++) {
                    try (PdfRenderer.Page page = document.openPage(i)) {
                        for (PdfPageTextContent block : page.getTextContents()) pages.add(block.getText());
                        pages.endPage();
                    }
                }
                // No partial result is made available on a page or document failure.
                ByteBuffer buffer = target.mapReadWrite();
                try { return pages.writeTo(buffer); }
                finally { SharedMemory.unmap(buffer); }
            }
        } catch (PdfPages.Failure failure) {
            return failure.reason;
        } catch (SecurityException failure) {
            return PdfPages.PROTECTED;
        } catch (IOException | ErrnoException | RuntimeException failure) {
            return PdfPages.INVALID;
        }
    }
}
