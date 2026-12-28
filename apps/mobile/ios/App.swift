// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Launch the private iOS reader in a single scene.
 * Scope: Window creation and the reader’s lifecycle.
 * Does NOT belong: Installing models or launching server processes.
 */

import UIKit
import MobileReader

@main
final class Application: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name:nil, sessionRole:session.role)
        config.delegateClass = Session.self
        return config
    }
}

final class Session: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let reader = Reader(nibName:nil, bundle:nil)

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let root = UIWindow(windowScene:scene)
        root.rootViewController = reader
        root.makeKeyAndVisible()
        window = root
    }

    func sceneDidDisconnect(_ scene: UIScene) { reader.disconnect() }
    func sceneDidEnterBackground(_ scene: UIScene) { reader.suspendPlayback() }
    func sceneWillEnterForeground(_ scene: UIScene) { reader.refreshAccess() }
}
