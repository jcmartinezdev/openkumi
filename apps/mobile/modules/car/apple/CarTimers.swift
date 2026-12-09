// The app's timers, kept going in a car while the phone's own screen is off.
//
// Everything the app does a moment later (every setTimeout in it: asking the computer again,
// telling it a call is still on, giving up on one that does not connect) is run by React Native,
// and while the app counts as in front React Native runs it in step with the phone's screen, each
// time that is drawn. In a car the app does count as in front, on the car's screen, while the phone
// lies locked with its own screen off: nothing is drawn there, so nothing comes due, until the
// phone is picked up. (That is how a call went on ringing in the car after it was ended there.)
//
// React Native has a second way of running timers, by the clock, which it uses once the app is no
// longer in front. Here it is told to use that way whenever the phone's own screen does not show
// the app, whatever else does. React Native offers no way to say so, so its keeper of timers
// (RCTTiming) is reached by name; where a later React Native has none by these names, nothing is done.
import ObjectiveC
import UIKit

enum Timers {
  private typealias Moved = @convention(c) (AnyObject, Selector) -> Void
  private typealias Create = @convention(c) (AnyObject, Selector, AnyObject?, Double, AnyObject?, ObjCBool) -> Void

  private static let toFront = NSSelectorFromString("appDidMoveToForeground")
  private static let toBack = NSSelectorFromString("appDidMoveToBackground")
  private static let create = NSSelectorFromString("createTimerForNextFrame:duration:jsSchedulingTime:repeats:")

  /// Whether the phone's own screen shows the app. Asked on the main thread, and replaced where it is tried without a phone.
  static var shown: () -> Bool = {
    MainActor.assumeIsolated {
      // Held to the ear its screen is dark too, which React Native knows of by itself.
      !UIDevice.current.proximityState && UIApplication.shared.connectedScenes.contains { $0 is UIWindowScene && $0.session.role == .windowApplication && $0.activationState == .foregroundActive }
    }
  }

  private static let lock = NSLock()
  /// React Native's keepers of timers, as they turn up: there is one for each time the app's code is started.
  private static let keepers = NSHashTable<AnyObject>.weakObjects()
  private static var kept = false
  /// React Native's own way of going back to the screen's step.
  private static var front: Moved?

  /// From now on. Asked on the main thread, when a car's screen is there: only then can the app be in front with the phone's screen off.
  static func keep() {
    guard !kept, let timing = NSClassFromString("RCTTiming"),
          let moved = class_getInstanceMethod(timing, toFront), class_getInstanceMethod(timing, toBack) != nil,
          let created = class_getInstanceMethod(timing, create)
    else { return }
    kept = true

    // React Native goes back to the screen's step when the app comes to the front, which it does on the car's screen too.
    let wasMoved = unsafeBitCast(method_getImplementation(moved), to: Moved.self)
    front = wasMoved
    let move: @convention(block) (AnyObject) -> Void = { keeper in
      note(keeper)
      guard Thread.isMainThread else { return wasMoved(keeper, toFront) }
      set(keeper)
    }
    method_setImplementation(moved, imp_implementationWithBlock(move))

    // A keeper is known here from its first timer on: one made before this was asked for, too.
    let wasCreated = unsafeBitCast(method_getImplementation(created), to: Create.self)
    let make: @convention(block) (AnyObject, AnyObject?, Double, AnyObject?, ObjCBool) -> Void = { keeper, id, duration, asked, repeats in
      wasCreated(keeper, create, id, duration, asked, repeats)
      if note(keeper) { DispatchQueue.main.async { set(keeper) } }
    }
    method_setImplementation(created, imp_implementationWithBlock(make))

    // The phone's screen comes and goes without the app as a whole doing so, while a car shows it.
    for name in [UIScene.didActivateNotification, UIScene.willDeactivateNotification, UIScene.didEnterBackgroundNotification, UIScene.willEnterForegroundNotification, UIScene.didDisconnectNotification, UIDevice.proximityStateDidChangeNotification] {
      NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { _ in
        // How things stand is only so once whoever was told has returned.
        DispatchQueue.main.async { settle() }
      }
    }
  }

  /// Puts every keeper on the way of running timers that fits how things stand now. On the main thread.
  static func settle() {
    lock.lock()
    let all = keepers.allObjects
    lock.unlock()
    all.forEach(set)
  }

  /// Notes a keeper of timers. Says whether it is new here.
  @discardableResult
  private static func note(_ keeper: AnyObject) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if keepers.contains(keeper) { return false }
    keepers.add(keeper)
    return true
  }

  /// In step with the phone's screen while that shows the app, by the clock while it does not. Either can be asked for again and again.
  private static func set(_ keeper: AnyObject) {
    if shown() { front?(keeper, toFront) } else { _ = keeper.perform(toBack) }
  }
}
