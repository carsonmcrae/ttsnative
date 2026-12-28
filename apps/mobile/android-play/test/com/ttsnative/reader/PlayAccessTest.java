// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise Play access decisions with an ephemeral local issuer.
 * Scope: Validate receipt integrity, identity, suspended and pending states, base plans and retry bounds.
 * Does NOT belong: Contacting Google, issuing real store receipts or using developer credentials.
 */

package com.ttsnative.reader;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.util.Base64;

public final class PlayAccessTest {
    private static final String APP = "com.ttsnative.reader";

    private PlayAccessTest() {}

    public static void main(String[] args) throws Exception {
        if (!PlayAccessTest.class.desiredAssertionStatus()) throw new IllegalStateException("Run with -ea");
        String data = "local fixture – synthetic proof";
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        KeyPair fixture = generator.generateKeyPair();
        Signature signer = Signature.getInstance("SHA1withRSA");
        signer.initSign(fixture.getPrivate());
        signer.update(data.getBytes(StandardCharsets.UTF_8));
        String sig = Base64.getEncoder().encodeToString(signer.sign());
        String encoded = Base64.getEncoder().encodeToString(fixture.getPublic().getEncoded());
        assert PlayAccess.verified(PlayAccess.licensingKey(encoded),data,sig);
        assert !PlayAccess.verified(generator.generateKeyPair().getPublic(),data,sig);
        assert !PlayAccess.verified(fixture.getPublic(),data + "!",sig);
        assert !PlayAccess.verified(fixture.getPublic(),data,"invalid!");
        assert !PlayAccess.verified(PlayAccess.licensingKey("invalid!"),data,sig);
        assert !PlayAccess.verified(PlayAccess.licensingKey(""),data,sig);
        assert PlayAccess.grants(APP,APP,PlayAccess.PRODUCT,true,false,true);
        assert !PlayAccess.grants(APP,"other",PlayAccess.PRODUCT,true,false,true);
        assert !PlayAccess.grants(APP,APP,"different",true,false,true);
        assert !PlayAccess.grants(APP,APP,PlayAccess.PRODUCT,false,false,true);
        assert !PlayAccess.grants(APP,APP,PlayAccess.PRODUCT,true,true,true);
        assert !PlayAccess.grants(APP,APP,PlayAccess.PRODUCT,true,false,false);
        assert PlayAccess.regularPlan("monthly","P1M",true,123);
        assert PlayAccess.regularPlan("annual","P1Y",true,456);
        assert !PlayAccess.regularPlan("monthly","P1Y",true,456);
        assert !PlayAccess.regularPlan("annual","P1M",true,123);
        assert !PlayAccess.regularPlan("annual","P1Y",false,456);
        assert !PlayAccess.regularPlan("monthly","P1M",true,0);
        assert !PlayAccess.regularPlan("other","P1M",true,123);
        assert PlayAccess.retryDelay(0,true,true) == 2000;
        assert PlayAccess.retryDelay(1,true,true) == 4000;
        assert PlayAccess.retryDelay(2,true,true) == 8000;
        assert PlayAccess.retryDelay(3,true,true) == 0;
        assert PlayAccess.retryDelay(0,false,true) == 0;
        assert PlayAccess.retryDelay(0,true,false) == 0;
    }
}
