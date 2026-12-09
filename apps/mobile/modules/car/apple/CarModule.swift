// The app's side of what a car shows (Car.swift): the app hands over the whole screen each time it
// changes, and hears what was tapped there.
import ExpoModulesCore

public class CarModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OpenKumiCar")

    // onConnected { connected }: a car's screen is there, or gone.
    // onPick { id, tap }: a row of the list was tapped. The car shows the bot as being called from
    // then on, until `show` answers the tap by its number.
    // onAction { id: "mute" | "unmute" | "dismiss", of }: a button of the call or of the alert `of` was.
    // onAction { id: "hangUp", of, end }: the call with `of` was ended on the car's screen, where it is
    // over already. `end` counts those endings: the app says with each screen how many it has heard of.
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

    // The app listens from now on. { connected }: whether a car's screen is there. { tapped, tap }: the
    // bot tapped there before the app could hear it and which tap that was, or "" and 0. { ends }: how
    // many calls were ended on the car's screen so far.
    AsyncFunction("start") { () -> [String: Any] in
      let (connected, tapped, tap, ends) = MainActor.assumeIsolated { Car.shared.start() }
      return ["connected": connected, "tapped": tapped, "tap": tap, "ends": ends]
    }.runOnQueue(.main)

    // What the car shows now. `tap` is the tap the app has looked into by now, or 0: the bot tapped is
    // shown as being called until then. `heard` is how many calls ended on the car's screen the app
    // had heard of when it worked this out: a call it tells of from before the last of them is not shown.
    AsyncFunction("show") { (screen: CarScreen, tap: Int, heard: Int) in
      MainActor.assumeIsolated { Car.shared.show(screen, tap: tap, heard: heard) }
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
