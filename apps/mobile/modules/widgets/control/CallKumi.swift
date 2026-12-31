// What the call button in Control Center, on the Lock Screen and on the Action button does: it opens
// the app and leaves word that the main assistant is to be called. iOS runs it in the app only when
// it is built into both the app and its widgets, which plugin.js sees to. (A link of the app's own,
// as a widget's tap is, cannot be opened from a control.)
import AppIntents
import Foundation

@available(iOS 18.0, *)
struct CallKumi: AppIntent {
  static let title: LocalizedStringResource = "Call your main assistant"
  static let description = IntentDescription("Opens OpenKumi and calls your main assistant.")
  static let openAppWhenRun = true
  // The button is where it is offered, not Shortcuts and Siri.
  static let isDiscoverable = false

  @MainActor
  func perform() async throws -> some IntentResult {
    // The app may only be starting: it finds this once it has (app/WidgetsModule.swift).
    UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: "OpenKumiControlTap")
    NotificationCenter.default.post(name: Notification.Name("OpenKumiControlTap"), object: nil)
    return .result()
  }
}
