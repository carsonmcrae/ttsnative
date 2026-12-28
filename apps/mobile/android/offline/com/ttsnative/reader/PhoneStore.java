// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep the two SDK-only test apps independent from Play.
 * Scope: Provide Light or explicitly test-only Pro access without any storefront.
 * Does NOT belong: Real subscription receipts or production entitlement decisions.
 */

package com.ttsnative.reader;

import android.content.pm.ApplicationInfo;
import org.json.JSONException;
import org.json.JSONObject;

final class PhoneStore {
    private final ReaderActivity host;

    PhoneStore(ReaderActivity host) { this.host = host; }

    void request(String action, String plan) throws JSONException {
        if (!"refresh".equals(action)) {
            host.error("BILLING");
            return;
        }
        boolean preview = "com.ttsnative.reader.testpro".equals(host.getPackageName())
                && (host.getApplicationInfo().flags & ApplicationInfo.FLAG_TEST_ONLY) != 0;
        host.reply(ReaderActivity.event("store").put("store", new JSONObject()
                .put("active", preview).put("supportsPurchases", false).put("prices", new JSONObject())));
    }

    void close() { /* No billing connection in the SDK-only builds. */ }
}
