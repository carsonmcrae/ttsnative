// swift-tools-version: 5.9
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Expose the mobile reader as a local Swift package.
 * Scope: Only iOS platform frameworks are linked.
 * Does NOT belong: External packages or build plugins.
 */

import PackageDescription

let package = Package(
    name: "MobileReader",
    platforms: [.iOS(.v16)],
    products: [.library(name: "MobileReader", targets: ["MobileReader"])],
    dependencies: [],
    targets: [.target(name:"MobileReader", path:".", exclude:["App.swift","TTSNative.xcodeproj","Info.plist","Preview.storekit","Generated"],
                      sources:["Reader.swift","Plans.swift"])]
)
