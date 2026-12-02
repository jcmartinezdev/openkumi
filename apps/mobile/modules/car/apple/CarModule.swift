// The app's side of what a car shows (Car.swift): the app hands over the whole screen each time it
// changes, and hears what was tapped there.
import ExpoModulesCore

public class CarModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OpenKumiCar")

    // onConnected { connected }: a car's screen is there, or gone.
    // onPick { id }: a row of the list was tapped.
    // onAction { id: "hangUp" | "mute" | "unmute" | "dismiss", of }: a button of the call or of the alert `of` was.
    // onAction { id: "noScreen", of }: the car would not show the screen of the call with `of`.
    Events("onConnected", "onPick", "onAction")

    OnCreate {
      DispatchQueue.main.async { [weak self] in
        MainActor.assumeIsolated {
          Car.shared.tell = { event, body in self?.sendEvent(event, body) }
        }
      }
    }

    // What follows runs on the main queue, where everything of the car's screen is done.

    // The app listens from now on. { connected }: whether a car's screen is there. { tapped }: the
    // bot tapped there before the app could hear it, or "".
    AsyncFunction("start") { () -> [String: Any] in
      let (connected, tapped) = MainActor.assumeIsolated { Car.shared.start() }
      return ["connected": connected, "tapped": tapped]
    }.runOnQueue(.main)

    AsyncFunction("show") { (screen: CarScreen) in
      MainActor.assumeIsolated { Car.shared.show(screen) }
    }.runOnQueue(.main)

    // Forgets the list kept for the next car, and the one shown: the phone has left the computer it was of.
    AsyncFunction("forget") {
      MainActor.assumeIsolated { Car.shared.leave() }
    }.runOnQueue(.main)

    // A picture for rows and calls to name: a PNG, in base64, and where the bot's emoji goes on it, if anywhere.
    AsyncFunction("keep") { (name: String, png: String, emoji: CarEmoji?) in
      MainActor.assumeIsolated { Car.shared.keep(name, png: png, emoji: emoji) }
    }.runOnQueue(.main)
  }
}
