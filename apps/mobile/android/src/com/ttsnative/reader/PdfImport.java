// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Let an isolated Android 15+ renderer read a single selected PDF.
 * Scope: Anonymous read-only input, bounded return buffer for text and page positions, caller timeout and cleanup.
 * Does NOT belong: Opening URLs, invoking a parser in the app process or granting storage access.
 */

package com.ttsnative.reader;

import android.content.*;
import android.os.*;
import android.os.ext.SdkExtensions;
import android.system.ErrnoException;
import java.io.*;
import java.nio.ByteBuffer;
import java.util.concurrent.*;

final class PdfImport implements ServiceConnection {
    private final CompletableFuture<Integer> length = new CompletableFuture<>();
    private final ParcelFileDescriptor source;
    private final SharedMemory output;

    private PdfImport(ParcelFileDescriptor source, SharedMemory output) {
        this.source = source;
        this.output = output;
    }

    // A picker can return a pipe. PdfRenderer needs seekable input, so unlink our private
    // scratch file before any user bytes enter it and give the isolated service only read access.
    private static ParcelFileDescriptor snapshot(Context context, byte[] bytes) throws IOException {
        File temp = File.createTempFile("pages-", ".tmp", context.getCacheDir());
        try (FileOutputStream writer = new FileOutputStream(temp);
             ParcelFileDescriptor reader = ParcelFileDescriptor.open(temp, ParcelFileDescriptor.MODE_READ_ONLY)) {
            if (!temp.delete()) throw new IOException();
            writer.write(bytes);
            return reader.dup();
        } finally {
            if (temp.exists() && !temp.delete()) temp.deleteOnExit();
        }
    }

    static PdfPages.Document extract(Context context, byte[] bytes) throws PdfPages.Failure {
        if (Build.VERSION.SDK_INT < 35 || SdkExtensions.getExtensionVersion(Build.VERSION_CODES.S) < 13)
            throw new PdfPages.Failure(PdfPages.UNAVAILABLE);
        try (ParcelFileDescriptor source = snapshot(context, bytes);
             SharedMemory output = SharedMemory.create("text", PdfPages.MAX_BUFFER)) {
            PdfImport request = new PdfImport(source, output);
            return request.run(context.getApplicationContext());
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new PdfPages.Failure(PdfPages.UNAVAILABLE);
        } catch (IOException | ErrnoException | ExecutionException | RuntimeException failure) {
            throw new PdfPages.Failure(PdfPages.INVALID);
        } catch (TimeoutException timeout) {
            throw new PdfPages.Failure(PdfPages.TIMEOUT);
        }
    }

    private PdfPages.Document run(Context context) throws InterruptedException, ExecutionException,
            TimeoutException, PdfPages.Failure, ErrnoException {
        Intent service = new Intent(context, PdfTextService.class);
        String instance = "pages" + Long.toHexString(System.nanoTime());
        boolean bound = context.bindIsolatedService(service, Context.BIND_AUTO_CREATE, instance,
                context.getMainExecutor(), this);
        try {
            if (!bound) throw new PdfPages.Failure(PdfPages.UNAVAILABLE);
            int size = length.get(25, TimeUnit.SECONDS);
            if (size <= 0) throw new PdfPages.Failure(size);
            ByteBuffer result = output.mapReadOnly();
            try {
                return PdfPages.readFrom(result, size);
            } finally { SharedMemory.unmap(result); }
        } finally {
            length.cancel(false);
            context.unbindService(this);
        }
    }

    @Override public void onServiceConnected(ComponentName name, IBinder remote) {
        if (length.isDone()) return;
        Message request = Message.obtain();
        request.getData().putParcelable("source", source);
        request.getData().putParcelable("output", output);
        request.replyTo = new Messenger(new Handler(Looper.getMainLooper(), reply -> {
            length.complete(reply.what);
            return true;
        }));
        try { new Messenger(remote).send(request); }
        catch (RemoteException | RuntimeException failure) { length.complete(PdfPages.INVALID); }
    }

    @Override public void onServiceDisconnected(ComponentName name) { length.complete(PdfPages.INVALID); }
    @Override public void onBindingDied(ComponentName name) { length.complete(PdfPages.UNAVAILABLE); }
    @Override public void onNullBinding(ComponentName name) { length.complete(PdfPages.UNAVAILABLE); }
}
