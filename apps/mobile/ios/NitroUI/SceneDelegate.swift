import NitroUIRuntime
import UIKit

final class SceneDelegate: NitroUISceneDelegate {
  private static let pebblyLinkKey = "flux.pebbly.link.v1"

  override func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    capturePebblyLink(connectionOptions.urlContexts)
    super.scene(scene, willConnectTo: session, options: connectionOptions)
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    capturePebblyLink(URLContexts)
  }

  /// Leaves `flux://pebbly?token=…` in storage for the JS hand-off poller.
  private func capturePebblyLink(_ contexts: Set<UIOpenURLContext>) {
    guard let url = contexts.first?.url,
          url.scheme == "flux",
          url.host == "pebbly" else { return }
    UserDefaults.standard.set(url.absoluteString, forKey: Self.pebblyLinkKey)
  }
}
