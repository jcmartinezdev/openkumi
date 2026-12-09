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
//
// A keeper is only ever told on the thread its timers are made on (the one the app's code runs
// on). Telling it from another while a timer is being made can leave it on the clock and waiting
// for the screen at once, which is as good as stopped. React Native's own telling, when the app as
// a whole leaves the front, can cross a timer that way too: so each timer made by the clock looks
// whether the keeper is still right, and puts it right if not.
import ObjectiveC
import UIKit

enum Timers {
  private typealias Moved = @convention(c) (AnyObject, Selector) -> Void
  private typealias Create = @convention(c) (AnyObject, Selector, AnyObject?, Double, AnyObject?, ObjCBool) -> Void
  private typealias Waiting = @convention(c) (AnyObject, Selector) -> ObjCBool

  private static let toFront = NSSelectorFromString("appDidMoveToForeground")
  private static let toBack = NSSelectorFromString("appDidMoveToBackground")
  private static let create = NSSelectorFromString("createTimerForNextFrame:duration:jsSchedulingTime:repeats:")
  private static let isPaused = NSSelectorFromString("isPaused")

  /// Whether the phone's own screen shows the app. Asked on the main thread, and replaced where it is tried without a phone.
  static var shown: () -> Bool = {
    MainActor.assumeIsolated {
      // Held to the ear its screen is dark too, which React Native knows of by itself.
      !UIDevice.current.proximityState && UIApplication.shared.connectedScenes.contains { $0 is UIWindowScene && $0.session.role == .windowApplication && $0.activationState == .foregroundActive }
    }
  }

  private static let lock = NSLock()
  /// React Native's keepers of timers, as they turn up (there is one for each time the app's code is
  /// started), each with the run loop of the thread its timers are made on.
  private static let keepers = NSMapTable<AnyObject, CFRunLoop>.weakToStrongObjects()
  /// What `shown` last said, for the threads that may not ask it.
  private static var shows = true
  private static var kept = false
  /// React Native's own way of going back to the screen's step.
  private static var front: Moved?
  /// Whether a keeper waits for the screen to be drawn rather than for the clock (as React Native has it, it is then not "paused").
  private static var waits: Waiting?

  /// From now on. Asked on the main thread, when a car's screen is there: only then can the app be in front with the phone's screen off.
  static func keep() {
    guard !kept, let timing = NSClassFromString("RCTTiming"),
          let moved = class_getInstanceMethod(timing, toFront), class_getInstanceMethod(timing, toBack) != nil,
          let created = class_getInstanceMethod(timing, create), let paused = class_getInstanceMethod(timing, isPaused)
    else { return }
    kept = true
    look()

    // React Native goes back to the screen's step when the app comes to the front, which it does on
    // the car's screen too. It says so on the main thread: the keeper is told on its own.
    let wasMoved = unsafeBitCast(method_getImplementation(moved), to: Moved.self)
    front = wasMoved
    waits = unsafeBitCast(method_getImplementation(paused), to: Waiting.self)
    let move: @convention(block) (AnyObject) -> Void = { keeper in
      guard Thread.isMainThread else { return wasMoved(keeper, toFront) }
      look()
      // One that has made no timer since is on no thread known here: it is left as it is unless the
      // phone does show the app, and its next timer puts it right.
      if !tell(keeper), showing() { wasMoved(keeper, toFront) }
    }
    method_setImplementation(moved, imp_implementationWithBlock(move))

    // A keeper is known here from its first timer on, one made before this was asked for too. This
    // runs on the thread its timers are made on.
    let wasCreated = unsafeBitCast(method_getImplementation(created), to: Create.self)
    let make: @convention(block) (AnyObject, AnyObject?, Double, AnyObject?, ObjCBool) -> Void = { keeper, id, duration, asked, repeats in
      wasCreated(keeper, create, id, duration, asked, repeats)
      let new = note(keeper)
      // One not seen before is on the screen's step still. And by the clock a keeper never waits for
      // the screen: one that does was crossed.
      if !showing(), new || waits?(keeper, isPaused).boolValue == false { set(keeper) }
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

  /// Has every keeper run its timers the way that fits how things stand now. On the main thread.
  static func settle() {
    look()
    lock.lock()
    let all = keepers.keyEnumerator().allObjects as [AnyObject]
    lock.unlock()
    all.forEach { _ = tell($0) }
  }

  /// Asks whether the phone's own screen shows the app, and keeps the answer. On the main thread.
  private static func look() {
    let now = shown()
    lock.lock()
    shows = now
    lock.unlock()
  }

  private static func showing() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return shows
  }

  /// Notes a keeper of timers with the thread it makes them on: the one this is asked on. Says whether it is new here.
  private static func note(_ keeper: AnyObject) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if keepers.object(forKey: keeper) != nil { return false }
    keepers.setObject(CFRunLoopGetCurrent(), forKey: keeper)
    return true
  }

  /// Has a keeper put right on its own thread. Says whether that thread is known.
  private static func tell(_ keeper: AnyObject) -> Bool {
    lock.lock()
    let loop = keepers.object(forKey: keeper)
    lock.unlock()
    guard let loop else { return false }
    CFRunLoopPerformBlock(loop, CFRunLoopMode.defaultMode.rawValue) { set(keeper) }
    CFRunLoopWakeUp(loop)
    return true
  }

  /// In step with the phone's screen while that shows the app, by the clock while it does not. On
  /// the keeper's own thread; either can be asked for again and again.
  private static func set(_ keeper: AnyObject) {
    guard !showing() else {
      front?(keeper, toFront)
      return
    }
    _ = keeper.perform(toBack)
    // One already on the clock and yet waiting for the screen is left so by that: React Native only
    // stops waiting for the screen on its way to the clock. So it is taken there once more.
    if waits?(keeper, isPaused).boolValue == false {
      front?(keeper, toFront)
      _ = keeper.perform(toBack)
    }
  }
}
