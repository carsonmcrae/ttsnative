// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Connect the Play edition to native subscription purchases and restoration.
 * Scope: One operation at a time, current signed purchases, native store pricing and acknowledgment.
 * Does NOT belong: Text and files, merchant credentials, a billing server or test entitlement overrides.
 */

package com.ttsnative.reader;

import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import com.android.billingclient.api.*;
import java.security.PublicKey;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

final class PhoneStore {
    private final ReaderActivity host;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final PublicKey key = PlayAccess.licensingKey(BuildConfig.PLAY_LICENSE_KEY);
    private final Set<String> acknowledgments = new HashSet<>();
    private BillingClient client;
    private PlayPlans plans = new PlayPlans();
    private String operation;
    private String selected;
    private int generation;
    private boolean closed;
    private boolean awaitingCheckout;
    private boolean active;
    private boolean pending;
    private boolean invalid;
    private boolean suspended;
    private boolean refreshAfter;
    private final Runnable scheduledRefresh = () -> request("refresh", "");
    private static final int OK = BillingClient.BillingResponseCode.OK;

    PhoneStore(ReaderActivity host) { this.host = host; }

    void request(String action, String plan) {
        if (closed) return;
        if (key == null) {
            publish(null, null);
            if (!"refresh".equals(action)) host.error("BILLING");
            return;
        }
        if (operation != null) {
            if (!"refresh".equals(action)) host.error("BUSY");
            return;
        }
        main.removeCallbacks(scheduledRefresh);
        operation = action;
        selected = plan;
        int ticket = ++generation;
        main.postDelayed(() -> {
            if (current(ticket)) finish("BILLING");
        }, 50000);
        if ("manage".equals(action)) {
            manage();
            return;
        }
        connect(ticket);
    }

    private void connect(int ticket) {
        if (client != null && client.isReady()) {
            query(ticket);
            return;
        }
        if (client != null) client.endConnection();
        client = BillingClient.newBuilder(host)
                .setListener((result, orders) -> main.post(() -> updated(result, orders)))
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection()
                .build();
        client.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(BillingResult result) {
                main.post(() -> {
                    if (!current(ticket)) return;
                    if (result.getResponseCode() == OK) query(ticket);
                    else finish("BILLING");
                });
            }
            @Override public void onBillingServiceDisconnected() {
                // The client reconnects on demand. The deadline still covers a lost response.
            }
        });
    }

    private void query(int ticket) {
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
                .setProductType(BillingClient.ProductType.SUBS).includeSuspendedSubscriptions(true).build();
        client.queryPurchasesAsync(params, (result, orders) -> main.post(() -> {
            if (!current(ticket)) return;
            if (result.getResponseCode() != OK) { finish("BILLING"); return; }
            reconcile(orders);
            if (active) {
                publish(null, null);
                for (Purchase order : orders) {
                    if (eligible(order) && !order.isAcknowledged()) acknowledge(order.getPurchaseToken(),0);
                }
                finish(null);
            } else if (pending || invalid || suspended) {
                finish(invalid ? "VERIFY" : suspended ? "SUSPENDED" : "PENDING");
            } else if (awaitingCheckout) {
                // A successful UI response is insufficient. Never relaunch checkout automatically.
                finish("BILLING");
            } else {
                offers(ticket);
            }
        }));
    }

    private boolean hasProduct(Purchase order) {
        return order.getProductsList().stream().anyMatch(p -> PlayAccess.PRODUCT.equals(p.getProductId()));
    }

    private boolean eligible(Purchase order) {
        if (!hasProduct(order) || order.getPurchaseToken().isEmpty()) return false;
        return PlayAccess.grants(host.getPackageName(), order.getPackageName(), PlayAccess.PRODUCT,
                order.getPurchaseState() == Purchase.PurchaseState.PURCHASED, order.isSuspended(),
                PlayAccess.verified(key,order.getOriginalJson(),order.getSignature()));
    }

    private void reconcile(List<Purchase> orders) {
        active = false;
        pending = false;
        invalid = false;
        suspended = false;
        for (Purchase order : orders) {
            if (!hasProduct(order)) continue;
            if (eligible(order)) active = true;
            else if (order.getPurchaseState() == Purchase.PurchaseState.PENDING) pending = true;
            else if (order.isSuspended()) suspended = true;
            else invalid = true;
        }
    }

    private void offers(int ticket) {
        client.queryProductDetailsAsync(PlayPlans.query(), (result, products) -> main.post(() -> {
            if (!current(ticket)) return;
            if (result.getResponseCode() != OK) { finish("BILLING"); return; }
            String displayed = plans.prices.get(selected);
            plans = new PlayPlans(products.getProductDetailsList());
            if (!"purchase".equals(operation)) {
                finish(plans.prices.isEmpty() ? "BILLING" : null);
                return;
            }
            BillingFlowParams flow = plans.confirmed(selected, displayed);
            if (flow == null || !host.hasWindowFocus()) { finish("PRICE"); return; }
            awaitingCheckout = true;
            BillingResult launch = client.launchBillingFlow(host, flow);
            if (launch.getResponseCode() != OK) updated(launch, Collections.emptyList());
        }));
    }

    private void updated(BillingResult result, List<Purchase> orders) {
        if (closed) return;
        if (!awaitingCheckout) {
            if (result.getResponseCode() == OK) {
                if (operation == null) request("refresh", "");
                else refreshAfter = true;
            }
            return;
        }
        switch (result.getResponseCode()) {
            case BillingClient.BillingResponseCode.USER_CANCELED:
                finish(null);
                break;
            case BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED:
                query(generation);
                break;
            case OK:
                if (orders != null && orders.stream().anyMatch(this::hasProduct)) query(generation);
                else finish("BILLING");
                break;
            default:
                finish("BILLING");
        }
    }

    private void acknowledge(String token, int attempt) {
        if (closed || (attempt == 0 && !acknowledgments.add(token))) return;
        if (!active) { acknowledgments.remove(token); return; }
        AcknowledgePurchaseParams params = AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build();
        client.acknowledgePurchase(params, result -> main.post(() -> {
            if (closed) return;
            long retry = PlayAccess.retryDelay(attempt, active, retryable(result.getResponseCode()));
            if (result.getResponseCode() == OK) {
                acknowledgments.remove(token);
            } else if (retry > 0) {
                main.postDelayed(() -> acknowledge(token,attempt + 1), retry);
            } else {
                acknowledgments.remove(token);
                publish(null,"ACK");
            }
        }));
    }

    private static boolean retryable(int response) {
        return response == BillingClient.BillingResponseCode.NETWORK_ERROR
                || response == BillingClient.BillingResponseCode.SERVICE_DISCONNECTED
                || response == BillingClient.BillingResponseCode.SERVICE_UNAVAILABLE
                || response == BillingClient.BillingResponseCode.ERROR;
    }

    private void manage() {
        Uri url = Uri.parse("https://play.google.com/store/account/subscriptions").buildUpon()
                .appendQueryParameter("sku",PlayAccess.PRODUCT)
                .appendQueryParameter("package",host.getPackageName()).build();
        try {
            host.startActivity(new Intent(Intent.ACTION_VIEW,url));
            finish(null);
        } catch (android.content.ActivityNotFoundException | SecurityException failure) {
            finish("BILLING");
        }
    }

    private boolean current(int ticket) {
        return !closed && operation != null && generation == ticket;
    }

    private void finish(String failure) {
        String completed = operation;
        operation = null;
        awaitingCheckout = false;
        publish("refresh".equals(completed) ? null : completed, failure);
        if (refreshAfter || active || pending) {
            main.postDelayed(scheduledRefresh, refreshAfter ? 0 : 300000);
            refreshAfter = false;
        }
    }

    private void publish(String completed, String failure) {
        try {
            JSONObject store = new JSONObject().put("active",active).put("supportsPurchases",key != null)
                    .put("prices",active || pending || invalid || suspended ? new JSONObject() : new JSONObject(plans.prices));
            if (failure != null) store.put("issue", failure);
            JSONObject reply = ReaderActivity.event("store").put("store",store);
            if (completed != null) reply.put("completed",completed);
            host.reply(reply);
        } catch (JSONException impossible) { host.error("BILLING"); }
    }

    void close() {
        closed = true;
        main.removeCallbacksAndMessages(null);
        if (client != null) client.endConnection();
        acknowledgments.clear();
    }
}
