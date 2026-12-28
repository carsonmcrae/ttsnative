// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Read Pro access from StoreKit, including purchases made on another device.
 * Scope: Store pricing, verified entitlements, restoration and subscription management.
 * Does NOT belong: Storing credit card information or trusting JavaScript for a successful transaction.
 */

import StoreKit
import UIKit

@MainActor
final class Plans {
    private weak var reader: Reader?
    private let ids = ["monthly":"com.ttsnative.reader.pro.monthly","annual":"com.ttsnative.reader.pro.annual"]
    private var products = [Product]()
    private var updates: Task<Void,Never>?
    private var requesting = false

    init(reader: Reader) { self.reader = reader }

    func start() {
        if updates == nil {
            updates = Task { [weak self] in
                for await result in Transaction.updates {
                    guard let self, case .verified(let item) = result, ids.values.contains(item.productID) else { continue }
                    await publish()
                    await item.finish()
                }
            }
        }
        perform("refresh",plan:nil)
    }

    private func publish(completed: String? = nil) async {
        var active = false
        for await result in Transaction.currentEntitlements {
            guard case .verified(let item) = result, ids.values.contains(item.productID),
                  item.revocationDate == nil, !item.isUpgraded, item.productType == .autoRenewable else { continue }
            active = true
        }
        let prices = ids.compactMapValues { id in products.first { $0.id == id }?.displayPrice }
        let store: [String:Any] = ["active":active,"prices":prices]
        var response: [String:Any] = ["event":"store","store":store]
        if let completed { response["completed"] = completed }
        reader?.reply(response)
    }

    func perform(_ action:String, plan:String?) {
        guard !requesting else {
            if action != "refresh" { reader?.reply(["event":"error","code":"BUSY"]) }
            return
        }
        requesting = true
        Task {
            defer { requesting = false }
            do {
                switch action {
                case "purchase": try await purchase(plan)
                case "restore": try await AppStore.sync()
                case "manage":
                    guard let scene = reader?.view.window?.windowScene else { throw StoreKitError.unknown }
                    try await AppStore.showManageSubscriptions(in:scene)
                default:
                    await publish()
                    products = try await Product.products(for:Array(ids.values)).filter { $0.type == .autoRenewable }
                }
                await publish(completed: action == "refresh" ? nil : action)
            } catch {
                await publish()
                if action != "refresh" { reader?.reply(["event":"error","code":"BILLING"]) }
            }
        }
    }

    private func purchase(_ plan:String?) async throws {
        guard let plan, let id = ids[plan], let product = products.first(where: { $0.id == id })
        else { throw StoreKitError.notAvailableInStorefront }
        switch try await product.purchase() {
        case .success(.verified(let transaction)):
            guard transaction.productID == id else { throw StoreKitError.unknown }
            await publish()
            await transaction.finish()
        case .pending: reader?.reply(["event":"error","code":"PENDING"])
        case .userCancelled: break
        default: throw StoreKitError.unknown
        }
    }
}
