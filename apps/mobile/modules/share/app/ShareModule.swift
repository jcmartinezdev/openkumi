// The app's side of its share sheet: it tells the sheet whom something can be sent to
// (shared/Whom.swift), and sends what the sheet could not (Deliveries.swift).
import ExpoModulesCore

public class ShareModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OpenKumiShareSheet")

    // Something the sheet left, or iOS gave up on, is the app's to send: `left` has it.
    Events("onLeft")

    OnCreate { Deliveries.shared.onLeft = { [weak self] in self?.sendEvent("onLeft", [:]) } }
    OnDestroy { Deliveries.shared.onLeft = nil }

    // Whom something can be sent to: a `Whom`, as JSON.
    AsyncFunction("whom") { (given: String) throws in try JSONDecoder().decode(Whom.self, from: Data(given.utf8)).write() }

    // What is left for the app to send, the oldest first, and whether iOS is still sending something.
    AsyncFunction("left") { (tag: String) async -> [String: Any] in
      let (kept, busy) = await Deliveries.shared.left(tag)
      return ["busy": busy, "kept": kept.map { one in
        [
          "id": one.id,
          "to": ["kind": one.to.kind, "id": one.to.id],
          "text": one.text,
          "mentions": one.mentions.map { ["kind": $0.kind, "person": $0.person, "owner": $0.owner, "botId": $0.botId].compactMapValues { $0 } },
          "files": one.files.enumerated().compactMap { place, file in Shelf.file(one.id, place).map { ["uri": $0.absoluteString, "name": file.name, "type": file.type, "size": file.size] as [String: Any] } },
          "writtenAt": one.written.timeIntervalSince1970 * 1000,
        ] as [String: Any]
      }]
    }

    // The app has taken one in: it is the app's from here on.
    AsyncFunction("taken") { (id: String) in Deliveries.shared.drop(id) }.runOnQueue(.main)

    // The phone has left its computer: nobody is there to send to, and nothing waits for it.
    AsyncFunction("forget") { () in
      Whom.forget()
      Deliveries.shared.dropAll()
    }.runOnQueue(.main)
  }
}

/** Hears from iOS of what it sent while the app was not running. */
public class ShareDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, handleEventsForBackgroundURLSession identifier: String, completionHandler: @escaping () -> Void) {
    // Expo tells iOS that the app is done once each module it asked has said so, and the others never do
    // for what they did not send. iOS would keep the app awake for half a minute: this answers for them.
    let asked = ExpoAppDelegateSubscriberRepository.subscribers.filter { $0.responds(to: #selector(UIApplicationDelegate.application(_:handleEventsForBackgroundURLSession:completionHandler:))) }.count
    if !Deliveries.shared.ended(identifier, done: { (0..<asked).forEach { _ in completionHandler() } }) { completionHandler() }
  }
}
