// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Match a Play subscription and verify its signed data on this device.
 * Scope: Plan terms, Play licensing public key parsing and receipt validation.
 * Does NOT belong: Handling user text, cloud services or inferring entitlements from settings.
 */

package com.ttsnative.reader;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

final class PlayAccess {
    static final String PRODUCT = "ttsnative_pro";

    private PlayAccess() {}

    static boolean regularPlan(String id, String period, boolean recurring, long amount) {
        return recurring && amount > 0 && (
                ("monthly".equals(id) && "P1M".equals(period)) ||
                ("annual".equals(id) && "P1Y".equals(period)));
    }

    static PublicKey licensingKey(String encoded) {
        if (encoded == null || encoded.isEmpty()) return null;
        try {
            byte[] data = Base64.getDecoder().decode(encoded);
            return KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(data));
        } catch (GeneralSecurityException | IllegalArgumentException invalid) {
            return null;
        }
    }

    // This is the Play purchase data verification protocol. Verify the exact original
    // JSON from BillingClient. The app never signs a receipt or saves it for later reuse.
    static boolean verified(PublicKey key, String data, String signature) {
        if (key == null || data == null || signature == null || data.isEmpty()) return false;
        try {
            Signature verifier = Signature.getInstance("SHA1withRSA");
            verifier.initVerify(key);
            verifier.update(data.getBytes(StandardCharsets.UTF_8));
            return verifier.verify(Base64.getDecoder().decode(signature));
        } catch (GeneralSecurityException | IllegalArgumentException invalid) {
            return false;
        }
    }

    static long retryDelay(int attempt, boolean active, boolean transientError) {
        return active && transientError && attempt >= 0 && attempt < 3 ? 2000L << attempt : 0;
    }

    static boolean grants(String expectedApp, String app, String product, boolean completed,
                          boolean suspended, boolean verified) {
        return verified && completed && !suspended && PRODUCT.equals(product)
                && expectedApp != null && expectedApp.equals(app);
    }
}
