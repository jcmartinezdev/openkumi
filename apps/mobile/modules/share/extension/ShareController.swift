// Where iOS starts the sheet: it hands over what was shared, and takes the sheet away when it is done.
import Intents
import SwiftUI
import UIKit

@objc(OpenKumiShareController)
final class ShareController: UIViewController {
  override func viewDidLoad() {
    super.viewDidLoad()
    let items = extensionContext?.inputItems.compactMap { $0 as? NSExtensionItem } ?? []
    let asked = (extensionContext?.intent as? INSendMessageIntent)?.conversationIdentifier
    let share = Share(items, asked: asked) { [weak self] in self?.extensionContext?.completeRequest(returningItems: nil) }
    let sheet = UIHostingController(rootView: Sheet(share: share, openApp: { [weak self] in self?.openApp() }, hold: { [weak self] in self?.isModalInPresentation = $0 }))
    addChild(sheet)
    sheet.view.frame = view.bounds
    sheet.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.addSubview(sheet.view)
    sheet.didMove(toParent: self)
  }

  /**
   * Brings the app to the front. iOS has no proper way for a share sheet to do that, so the app this
   * sheet is shown over is asked to. Should that stop working, the sheet closes, and that is all.
   */
  private func openApp() {
    var at: UIResponder? = self
    while let here = at {
      if let app = here as? UIApplication { app.open(URL(string: "openkumi://")!) }
      at = here.next
    }
    extensionContext?.completeRequest(returningItems: nil)
  }
}
