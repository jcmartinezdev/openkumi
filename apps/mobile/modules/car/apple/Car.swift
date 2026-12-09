// What a car shows of the app, through CarPlay: the bots as a list, to call one with a tap, and
// the call while it lasts. The app says what to show (src/car.ts), as a whole each time, and this
// puts it on the car's screen with the screens CarPlay offers an app that is talked with: a list,
// the screen for a voice, and an alert. Nothing else can be drawn there.
//
// Over the list at most one thing shows at a time: the call or an alert. Putting one up and taking
// it down take a moment each, and CarPlay refuses a second while the first is on its way, so they
// are done one after the other, each time towards what the app wants by then.
//
// A car's screen is there before the app has started (a phone locked in a pocket) and before it has
// reached the computer, which takes a few seconds. Meanwhile the car shows the list it showed last
// (CarPictures.swift), and a bot tapped there is called once the app is up.
//
// A tap on a bot is answered here, at once: the call's screen comes up saying the bot is being
// called, and it rings (CarRing.swift). The app hears of the tap at the same time, and what it then
// hands over says how the call stands; until it does, the screen stays as the tap left it.
//
// Ending a call is done here at once as well, whatever stage the call is at: the ringing stops and
// the list is back, without waiting for the app, which is told and hangs up. What the app still
// says of that call until it has heard is not shown (`ends`). And nothing is shown as being called
// for ever: a call that has not come about after a while is ended from here (`longest`).
import CarPlay
import ExpoModulesCore
import UIKit

struct CarRow: Record {
  @Field var id = ""
  @Field var title = ""
  @Field var detail = ""
  /// The name of a picture handed over with `keep`, or none.
  @Field var picture = ""
  /// The same for the whole bot, which the call's screen shows from the tap on.
  @Field var whole = ""
  /// Put on the picture's sign, or drawn in its place when there is none.
  @Field var emoji = ""
}

/// Where the emoji goes on a picture: see EmojiSpot.
struct CarEmoji: Record {
  @Field var x: Double = 0.5
  @Field var y: Double = 0.5
  @Field var size: Double = 0
  @Field var angle: Double = 0
}

struct CarCall: Record {
  /// Whose call it is: another one is another screen.
  @Field var id = ""
  @Field var name = ""
  /// "calling", "listening", "working" or "muted".
  @Field var state = "calling"
  @Field var picture = ""
  @Field var emoji = ""
}

struct CarAlert: Record {
  @Field var id = ""
  /// From the longest way of saying it to the shortest: the car shows the longest that fits.
  @Field var titles: [String] = []
  @Field var button = "OK"
}

struct CarScreen: Record {
  @Field var rows: [CarRow] = []
  /// Said in the list's place while it has no rows.
  @Field var note = ""
  @Field var noteDetail = ""
  /// A spinner with the note: something is on its way.
  @Field var busy = false
  @Field var call: CarCall?
  @Field var alert: CarAlert?
  /// Nothing is known yet: the list the car showed last stays until there is.
  @Field var wait = false
  /// There are no bots to call (no computer, or none on it): the list kept from last time is wrong.
  @Field var forget = false
}

@MainActor
final class Car: NSObject, CPInterfaceControllerDelegate {
  static let shared = Car()

  /// Tells the app what was done on the car's screen. Set by the module once the app runs.
  var tell: ((_ event: String, _ body: [String: Any]) -> Void)?

  private var interface: CPInterfaceController?
  private var list: CPListTemplate?
  /// Until the app says otherwise: a spinner, unless there is a list from last time.
  private static var waiting: CarScreen {
    // A record's fields are set in place.
    let screen = CarScreen()
    screen.busy = true
    return screen
  }
  private var wanted = Car.waiting
  /// The app has said what to show since it started. Until then the car shows the list kept from last time.
  private var answered = false
  private var kept: KeptList?
  /// What the list kept for the next car was filled with, and which of its rows have their whole bot.
  private var keptKey: String?
  private var keptMark: String?
  /// Keeps the list a moment after it last changed: its pictures come one by one.
  private var keeping: DispatchWorkItem?
  /// What the list was last filled with, in short: it is only filled again when that differs.
  private var filled: String?
  /// Pictures the list wanted and did not have yet: one that comes fills it again.
  private var missing: Set<String> = []
  private var pictures: [String: (image: UIImage, spot: EmojiSpot?)] = [:]
  /// The same pictures as the car showed them, by name, emoji and size.
  private var sized: [String: UIImage] = [:]
  /// The app hears what is tapped: it has started and said so (`start`).
  private var listening = false
  /// A bot tapped before the app could hear it, and which tap that was.
  private var tapped: (id: String, tap: Int)?

  /// A bot tapped in the list, shown as being called from the tap on, until the app says how the call stands.
  private struct Ringing {
    /// Which tap: the app answers it by its number.
    let tap: Int
    let id: String
    let name: String
    let image: UIImage?
  }
  private var ringing: Ringing?
  private var taps = 0
  /// How many calls were ended from the car. The app says with each screen it hands over how many of
  /// them it has heard of: one that tells of a call from before the last of them is behind, and its call is not shown.
  private var ends = 0
  /// Calls the tap off when the app never answers it.
  private var late: DispatchWorkItem?
  /// How long the app is given to answer a tap, in seconds: to start, when the car is the only
  /// screen it is on, and to learn from the computer whether the bot is still there (ten seconds at most).
  private static let patience = 20.0
  /// Ends a call that is shown as being called for too long.
  private var stuck: DispatchWorkItem?
  /// How long a bot is shown as being called, and rings, at most, in seconds. The app gives up on a
  /// call sooner than this, and says why (after `patience` at most to answer the tap, and 35 seconds
  /// for the computer to answer the call); this is for when it does not.
  private static let longest = 60.0
  private let ring = Ring()
  /// The call the car shows: the app's own, or else that of the bot just tapped.
  private var calling: (id: String, state: String)? {
    if let call = wanted.call { return (call.id, call.state) }
    if let ringing { return (ringing.id, "calling") }
    return nil
  }
  /// The side of the picture on the call's screen, in points: the most CarPlay takes there.
  private static let callSide: CGFloat = 150

  /// What shows over the list.
  private enum Over: Equatable {
    case nothing
    case call(String)
    case alert(String)
  }
  private var over = Over.nothing
  /// The list is on the car's screen: only then can anything be put over it.
  private var rooted = false
  /// One is being put up or taken down.
  private var settling = false
  /// The one CarPlay refused to put up: not tried again until something else is wanted.
  private var refused: Over?
  private var voice: CPVoiceControlTemplate?
  /// How often the call's screen was asked again for the state it should be in.
  private var asked = 0

  var connected: Bool { interface != nil }
  /// The app is what the car's screen shows, rather than a map or the car's own screens.
  var inFront = true

  // ---- the car

  func connect(_ interface: CPInterfaceController) {
    self.interface = interface
    interface.delegate = self
    let list = CPListTemplate(title: "OpenKumi", sections: [])
    self.list = list
    filled = nil
    if !answered && kept == nil {
      kept = KeptList.read()
      keptKey = kept?.key
      keptMark = kept?.mark
    }
    over = .nothing
    settling = false
    refused = nil
    voice = nil
    rooted = false
    fill()
    interface.setRootTemplate(list, animated: false) { [weak self] _, _ in
      self?.rooted = true
      self?.settle()
    }
    tell?("onConnected", ["connected": true])
  }

  func disconnect() {
    interface = nil
    list = nil
    voice = nil
    over = .nothing
    settling = false
    tapped = nil
    drop()
    // The next car starts with the list alone, until the app says what else there is.
    wanted.call = nil
    wanted.alert = nil
    // A call that goes on without the car (one made on the phone) holds the sound itself.
    sound()
    tell?("onConnected", ["connected": false])
  }

  // ---- what the app wants shown

  func keep(_ name: String, png: String, emoji spot: CarEmoji?) {
    guard let data = Data(base64Encoded: png), let image = UIImage(data: data) else { return }
    pictures[name] = (image, spot.map { EmojiSpot(x: $0.x, y: $0.y, size: $0.size, angle: $0.angle) })
    sized = sized.filter { !$0.key.hasPrefix("\(name)\u{1}") }
    if missing.contains(name) {
      filled = nil
      fill()
    } else if wanted.rows.contains(where: { $0.whole == name }) {
      keepSoon()
    }
  }

  /// What the app wants shown now. `tap` is the tap it has looked into by now (`pick`), or 0.
  /// `heard` is how many calls ended from the car the app had heard of when it worked this out.
  func show(_ screen: CarScreen, tap: Int, heard: Int) {
    // A call was ended on the car's screen, and the app, which has not heard yet, or is only now
    // hanging up, tells of it all the same: it does not come back for that moment.
    if heard < ends { screen.call = nil }
    // From here on what the app hands over says how the tapped bot's call stands. So does a call of
    // its own, or something it has to say, which comes before any call.
    if let ringing, ringing.tap == tap || screen.call != nil || screen.alert != nil { drop() }
    // The list from last time stays until the app knows better.
    if !(screen.wait && !answered) {
      answered = true
      kept = nil
      wanted = screen
      if screen.forget, keptKey != nil { forgetList() }
      fill()
    }
    sound()
    settle()
  }

  /// The list kept for the next car is of a computer the phone has left, or that has no bots.
  func forgetList() {
    kept = nil
    keptKey = nil
    keptMark = nil
    KeptList.forget()
  }

  /// The phone has left the computer: its bots go from the car's screen too, until the app says what to show.
  func leave() {
    wanted = Car.waiting
    filled = nil
    forgetList()
    fill()
    settle()
  }

  /// The app hears what is tapped from now on. Says whether a car is there, which bot was tapped
  /// before the app could hear it, and how many calls were ended from the car so far (`ends`).
  func start() -> (connected: Bool, tapped: String, tap: Int, ends: Int) {
    listening = true
    let waiting = tapped
    tapped = nil
    return (connected, waiting?.id ?? "", waiting?.tap ?? 0, ends)
  }

  /// A bot was tapped: the car shows it as being called, and rings, from now. The app looks into
  /// the tap meanwhile (may it listen, is the bot still there) and calls; it answers with the tap's number.
  private func pick(_ id: String, name: String, image: UIImage?) {
    // Something is over the list already, or on its way there.
    guard connected, wanted.call == nil, wanted.alert == nil, ringing == nil else { return }
    taps += 1
    let tap = taps
    ringing = Ringing(tap: tap, id: id, name: name, image: image)
    // The app hears of it now, or once it has started (`start`).
    if listening { tell?("onPick", ["id": id, "tap": tap]) } else { tapped = (id, tap) }
    let item = DispatchWorkItem { [weak self] in
      guard let self, let ringing = self.ringing, ringing.tap == tap else { return }
      self.end(ringing.id)
    }
    late = item
    DispatchQueue.main.asyncAfter(deadline: .now() + Car.patience, execute: item)
    sound()
    settle()
  }

  /// The tapped bot is no longer shown as being called by the tap alone: the app has answered it, or it was called off.
  private func drop() {
    ringing = nil
    late?.cancel()
    late = nil
  }

  /// The call was ended from the car: with its End button, by taking its screen down, or because it
  /// was shown as being called for too long. It is over on the car's screen here and now, whatever
  /// stage it was at and whether or not the app answers: the ringing stops and the list is back. The
  /// app is told, and hangs up; `end` is which ending this was, for it to say it has heard.
  private func end(_ id: String) {
    ends += 1
    if let ringing, ringing.id == id {
      drop()
      tapped = nil
    }
    if wanted.call?.id == id { wanted.call = nil }
    sound()
    settle()
    tell?("onAction", ["id": "hangUp", "of": id, "end": ends])
  }

  /// It rings while the car shows a bot as being called, and not for ever (`longest`).
  private func sound() {
    let on = connected && wanted.alert == nil && calling?.state == "calling"
    ring.ring(on)
    if !on {
      stuck?.cancel()
      stuck = nil
    } else if stuck == nil {
      let item = DispatchWorkItem { [weak self] in
        guard let self else { return }
        self.stuck = nil
        if let call = self.calling, call.state == "calling" { self.end(call.id) }
      }
      stuck = item
      DispatchQueue.main.asyncAfter(deadline: .now() + Car.longest, execute: item)
    }
  }

  private func fill() {
    guard let list else { return }
    if !answered, let kept {
      // What the car showed last, as it showed it, until the app says what to show now.
      guard filled == nil else { return }
      filled = kept.key
      let items = kept.rows.map { row -> CPListItem in
        let item = CPListItem(text: row.title, detailText: nil, image: row.image.flatMap { UIImage(data: $0, scale: 3) })
        item.handler = { [weak self] _, done in
          // The row needs no spinner: the call's screen comes up over the list.
          done()
          // A list kept before a tap rang has no whole bots: the head it is, small, that once. The whole
          // bot is kept square, as the app drew it: the room around it is left out here, as for any call.
          let whole = row.whole.flatMap { UIImage(data: $0, scale: 3) }.flatMap { drawPicture($0, spot: nil, emoji: "", side: Car.callSide, tight: true) }
          self?.pick(row.id, name: row.title, image: whole ?? row.image.flatMap { UIImage(data: $0, scale: 3) })
        }
        return item
      }
      list.updateSections(items.isEmpty ? [] : [CPListSection(items: items)])
      return
    }
    // A list that is filled again starts over on the car's screen, so it is left alone while it says the same.
    let rows = wanted.rows.map { [$0.id, $0.title, $0.detail, $0.picture, $0.emoji, pictures[$0.picture] == nil ? "" : "drawn"].joined(separator: "\u{1}") }
    let now = (rows + [wanted.note, wanted.noteDetail, wanted.busy ? "busy" : ""]).joined(separator: "\u{2}")
    if now == filled { return }
    filled = now
    missing = Set(wanted.rows.map(\.picture).filter { !$0.isEmpty && pictures[$0] == nil })
    let size = CPListItem.maximumImageSize
    let side = min(size.width, size.height)
    // A car shows no more rows than this.
    let shown = wanted.rows.prefix(Int(CPListTemplate.maximumItemCount))
    let images = shown.map { picture($0.picture, emoji: $0.emoji, side: side) }
    let items = zip(shown, images).map { row, image -> CPListItem in
      let item = CPListItem(text: row.title, detailText: row.detail.isEmpty ? nil : row.detail, image: image)
      item.handler = { [weak self] _, done in
        done()
        guard let self else { return }
        // Its head, until the app has handed over the whole bot.
        self.pick(row.id, name: row.title, image: self.callPicture(self.pictures[row.whole] == nil ? row.picture : row.whole, emoji: row.emoji))
      }
      return item
    }
    list.emptyViewTitleVariants = wanted.note.isEmpty ? [] : [wanted.note]
    list.emptyViewSubtitleVariants = wanted.noteDetail.isEmpty ? [] : [wanted.noteDetail]
    if #available(iOS 18.4, *) { list.showsSpinnerWhileEmpty = wanted.busy }
    list.updateSections(items.isEmpty ? [] : [CPListSection(items: items)])
    keepSoon()
  }

  private func keepSoon() {
    keeping?.cancel()
    let item = DispatchWorkItem { [weak self] in self?.keepList() }
    keeping = item
    DispatchQueue.main.asyncAfter(deadline: .now() + 1, execute: item)
  }

  /// Keeps the list for the next car as it shows now, without what only holds now (a call on another
  /// device), and with each bot whole, for the call's screen when one is tapped there. The same key as
  /// in `fill`, so the app's list, when it says the same next time, is not filled in again.
  private func keepList() {
    let shown = wanted.rows.prefix(Int(CPListTemplate.maximumItemCount))
    guard answered, !shown.isEmpty else { return }
    let key = (shown.map { [$0.id, $0.title, "", $0.picture, $0.emoji, pictures[$0.picture] == nil ? "" : "drawn"].joined(separator: "\u{1}") } + ["", "", ""]).joined(separator: "\u{2}")
    let mark = KeptList.mark(key: key, whole: shown.map { pictures[$0.whole] != nil })
    if mark == keptMark { return }
    keptKey = key
    keptMark = mark
    let size = CPListItem.maximumImageSize
    let side = min(size.width, size.height)
    KeptList.keep(key: key, rows: shown.map { row in
      (row.id, row.title, picture(row.picture, emoji: row.emoji, side: side), pictures[row.whole] == nil ? nil : picture(row.whole, emoji: row.emoji, side: Car.callSide))
    })
  }

  /// A picture the app handed over with the emoji on its sign, or the emoji drawn as one, at the size the car wants.
  private func picture(_ name: String, emoji: String, side: CGFloat, tight: Bool = false) -> UIImage? {
    let handed = pictures[name]
    let key = "\(name)\u{1}\(emoji)\u{1}\(Int(side))\(tight ? "\u{1}tight" : "")"
    if handed != nil, let drawn = sized[key] { return drawn }
    let drawn = drawPicture(handed?.image, spot: handed?.spot, emoji: emoji, side: side, tight: tight)
    if handed != nil { sized[key] = drawn }
    return drawn
  }

  /// The same for the call's screen: the bot alone, without the room around it (see drawPicture).
  private func callPicture(_ name: String, emoji: String) -> UIImage? {
    picture(name, emoji: emoji, side: Car.callSide, tight: true)
  }

  // ---- the call and the alert, over the list

  private func settle() {
    guard let interface, rooted, !settling else { return }
    let want: Over = wanted.alert.map { .alert($0.id) } ?? calling.map { .call($0.id) } ?? .nothing
    if want != refused { refused = nil }
    if over == want {
      if case .call = over { showState() }
      return
    }
    // Taken down from the car meanwhile: there is nothing to take down.
    if over != .nothing, interface.presentedTemplate == nil {
      over = .nothing
      voice = nil
    }
    if over != .nothing {
      settling = true
      interface.dismissTemplate(animated: true) { [weak self] _, _ in
        guard let self else { return }
        self.over = .nothing
        self.voice = nil
        self.settling = false
        self.settle()
      }
      return
    }
    guard want != refused, let template = template(for: want) else { return }
    settling = true
    interface.presentTemplate(template, animated: true) { [weak self] shown, _ in
      guard let self else { return }
      self.settling = false
      if shown {
        self.over = want
      } else {
        self.refused = want
        // A call may only go on while its screen shows, and without it there is no way to end it from
        // the car: the app is told, and ends the call if it was made from here.
        if case .call(let id) = want {
          if self.ringing?.id == id {
            self.drop()
            self.tapped = nil
          }
          self.tell?("onAction", ["id": "noScreen", "of": id])
          self.sound()
        }
      }
      self.settle()
    }
  }

  /// Puts the call's screen in the state the call is in. The car takes only so many changes in a
  /// short while and drops the rest without saying so (a call goes through three as it begins), so a
  /// moment later it is looked at again, and asked again if it still shows another: a few times, not for ever.
  private func showState(again: Bool = false) {
    guard case .call = over, let call = calling, let voice, voice.activeStateIdentifier != call.state else {
      asked = 0
      return
    }
    if again {
      guard asked < 4 else { return }
      asked += 1
    } else {
      asked = 0
    }
    voice.activateVoiceControlState(withIdentifier: call.state)
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
      guard let self, !self.settling else { return }
      self.showState(again: true)
    }
  }

  private func template(for over: Over) -> CPTemplate? {
    switch over {
    case .nothing:
      return nil
    case .alert:
      guard let alert = wanted.alert else { return nil }
      let id = alert.id
      return CPAlertTemplate(titleVariants: alert.titles, actions: [
        CPAlertAction(title: alert.button, style: .default) { [weak self] _ in self?.tell?("onAction", ["id": "dismiss", "of": id]) }
      ])
    case .call:
      let template: CPVoiceControlTemplate
      if let call = wanted.call {
        template = voiceTemplate(call.id, name: call.name, state: call.state, image: callPicture(call.picture, emoji: call.emoji))
      } else if let ringing {
        template = voiceTemplate(ringing.id, name: ringing.name, state: "calling", image: ringing.image)
      } else {
        return nil
      }
      voice = template
      return template
    }
  }

  /// The call's screen (CarCallScreen.swift), its buttons told to the app. Hanging up is done here (`end`).
  private func voiceTemplate(_ id: String, name: String, state now: String, image: UIImage?) -> CPVoiceControlTemplate {
    callScreen(name: name, state: now, image: image) { [weak self] action in
      if action == "hangUp" { self?.end(id) } else { self?.tell?("onAction", ["id": action, "of": id]) }
    }
  }

  // ---- CPInterfaceControllerDelegate

  /// The call's screen was taken down from the car (with the car's own Back button, say), not by the
  /// app: the call ends with it, since a call may only go on while its screen shows. Looking at a map
  /// meanwhile is not that: the screen is still up when the app is come back to, and the call goes
  /// on. Which of the two it is shows a moment later.
  func templateDidDisappear(_ aTemplate: CPTemplate, animated: Bool) {
    guard !settling, aTemplate === voice else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in
      guard let self, self.inFront, !self.settling, aTemplate === self.voice, case .call(let id) = self.over else { return }
      self.over = .nothing
      self.voice = nil
      self.end(id)
    }
  }
}
