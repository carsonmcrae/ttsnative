// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Select localized, recurring Play base plans without introductory offers.
 * Scope: Keep opaque Play offer tokens on the Android side of the WebView bridge.
 * Does NOT belong: Granting access, cached purchase receipts or changing prices.
 */

package com.ttsnative.reader;

import com.android.billingclient.api.*;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

final class PlayPlans {
    final Map<String,String> prices = new HashMap<>();
    private final Map<String,BillingFlowParams> flows = new HashMap<>();

    static QueryProductDetailsParams query() {
        QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder()
                .setProductId(PlayAccess.PRODUCT)
                .setProductType(BillingClient.ProductType.SUBS)
                .build();
        return QueryProductDetailsParams.newBuilder()
                .setProductList(Collections.singletonList(product)).build();
    }

    PlayPlans() {}

    PlayPlans(List<ProductDetails> products) {
        for (ProductDetails product : products) {
            if (!PlayAccess.PRODUCT.equals(product.getProductId())
                    || !BillingClient.ProductType.SUBS.equals(product.getProductType())) continue;
            List<ProductDetails.SubscriptionOfferDetails> offers = product.getSubscriptionOfferDetails();
            if (offers == null) continue;
            for (ProductDetails.SubscriptionOfferDetails offer : offers) add(product,offer);
        }
    }

    private void add(ProductDetails product, ProductDetails.SubscriptionOfferDetails offer) {
        List<ProductDetails.PricingPhase> phases = offer.getPricingPhases().getPricingPhaseList();
        if (phases.size() != 1 || offer.getOfferId() != null
                || offer.getInstallmentPlanDetails() != null) return;
        String plan = offer.getBasePlanId();
        ProductDetails.PricingPhase phase = phases.get(0);
        boolean recurring = phase.getRecurrenceMode() == ProductDetails.RecurrenceMode.INFINITE_RECURRING;
        if (!PlayAccess.regularPlan(plan,phase.getBillingPeriod(),recurring,phase.getPriceAmountMicros())) return;
        BillingFlowParams.ProductDetailsParams params = BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(product).setOfferToken(offer.getOfferToken()).build();
        flows.put(plan, BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(params)).build());
        prices.put(plan, phase.getFormattedPrice());
    }

    BillingFlowParams confirmed(String plan, String displayed) {
        if (displayed == null || !displayed.equals(prices.get(plan))) return null;
        return flows.get(plan);
    }
}
