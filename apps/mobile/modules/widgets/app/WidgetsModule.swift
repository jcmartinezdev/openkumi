// The app's side of its widgets: it hands them how to reach the computer and what the bots look
// like (shared/Handed.swift), says when there is something new to show, and hears of a tap on the
// call button in Control Center (control/CallKumi.swift). A tap on a widget comes as a link.
import ExpoModulesCore
import UIKit
import WidgetKit

/** Where the bot's emoji goes on a picture: the centre and the font's size as shares of its side, and its tilt in degrees. */
struct WidgetEmoji: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var size: Double = 0
  @Field var angle: Double = 0
}

/** A picture the app drew, as PNG in base64, without the emoji: the app's drawing has none. */
struct WidgetPicture: Record {
  @Field var png: String = ""
  @Field var emoji: WidgetEmoji?
}

struct WidgetAddress: Record {
  @Field var url: String = ""
  @Field var patience: Double = 0
}

struct WidgetServer: Record {
  @Field var key: String = ""
  @Field var serverId: String?
  @Field var addresses: [WidgetAddress] = []
  @Field var language: String = "en"
  @Field var locale: String = "en-US"
}

public class WidgetsModule: Module {
  /** Where the control leaves word of a tap, and what it calls out: the same names as in control/CallKumi.swift. */
  private static let tap = "OpenKumiControlTap"
  private var watching: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("OpenKumiWidgets")

    // The call button in Control Center was tapped: `taken` says when.
    Events("onTap")

    OnCreate { [weak self] in
      self?.watching = NotificationCenter.default.addObserver(forName: Notification.Name(Self.tap), object: nil, queue: .main) { _ in
        self?.sendEvent("onTap", [:])
      }
    }

    OnDestroy {
      if let watching = self.watching { NotificationCenter.default.removeObserver(watching) }
    }

    // The computer to reach. Gives back the pass its widgets' taps come with: the one there is, while the pairing is the same.
    AsyncFunction("pair") { (server: WidgetServer) throws -> String in
      let before = Handed.readPaired()
      let now = Paired(
        key: server.key,
        serverId: server.serverId,
        addresses: server.addresses.map { Paired.Address(url: $0.url, patience: $0.patience) },
        language: server.language,
        locale: server.locale,
        pass: before?.key == server.key ? before!.pass : UUID().uuidString
      )
      if now == before { return now.pass }
      // Another computer: what is kept of the one before goes.
      if let before, before.key != now.key {
        Handed.forgetAll()
        Talked.forgetAll()
      }
      let status = Handed.write(now)
      guard status == errSecSuccess else { throw Exception(name: "ERR_KEYCHAIN", description: "The widgets could not be told of the computer (\(status)).") }
      reloadAll()
      return now.pass
    }

    // The phone has left the computer: the widgets forget it. A bot's picture can be left even with no computer.
    AsyncFunction("forget") { () throws in
      let paired = Handed.readPaired() != nil
      let status = Handed.forgetAll()
      Talked.forgetAll()
      if paired { reloadAll() }
      guard status == errSecSuccess || status == errSecItemNotFound else { throw Exception(name: "ERR_KEYCHAIN", description: "The widgets could not be made to forget the computer (\(status)).") }
    }

    // The bots there are pictures of, each with the label it was drawn with.
    AsyncFunction("drawn") { () -> [String: String] in Handed.bots() }

    // What a bot looks like. `label` says what it was drawn from, for the app to tell whether that changed.
    AsyncFunction("draw") { (id: String, label: String, color: String, emoji: String, head: WidgetPicture, whole: WidgetPicture) in
      // As many pixels as the largest place each goes, three to a point.
      _ = Handed.write(Drawn(color: color, head: compose(head, emoji: emoji, side: 132), whole: compose(whole, emoji: emoji, side: 330)), bot: id, label: label)
    }

    // A bot that is gone.
    AsyncFunction("erase") { (id: String) in
      Handed.forgetBot(id)
      Talked.forget(id)
    }

    // The owner wrote to this bot: iOS may offer it at the top of its share sheet (shared/Talked.swift).
    Function("talked") { (id: String, name: String) in Talked.to(id, name: name) }
    Function("untalked") { (id: String) in Talked.forget(id) }

    // There is something new to show: every widget asks the computer again.
    Function("reload") { reloadAll() }

    // When the control was tapped, in seconds since 1970, if the app has not heard of it yet. Heard once.
    Function("taken") { () -> Double? in
      let defaults = UserDefaults.standard
      guard let at = defaults.object(forKey: Self.tap) as? Double else { return nil }
      defaults.removeObject(forKey: Self.tap)
      return at
    }
  }
}

/** Every widget, and the call button, which has the main assistant's name. */
private func reloadAll() {
  WidgetCenter.shared.reloadAllTimelines()
  if #available(iOS 18.0, *) { ControlCenter.shared.reloadAllControls() }
}

/** The app's picture at `side` pixels with the emoji put on its sign, small enough for the keychain. */
private func compose(_ picture: WidgetPicture, emoji: String, side: CGFloat) -> Data? {
  guard let data = Data(base64Encoded: picture.png), let image = UIImage(data: data) else { return nil }
  let format = UIGraphicsImageRendererFormat()
  format.scale = 1
  format.opaque = false
  let box = CGSize(width: side, height: side)
  let drawn = UIGraphicsImageRenderer(size: box, format: format).image { context in
    image.draw(in: CGRect(origin: .zero, size: box))
    guard let spot = picture.emoji, !emoji.isEmpty else { return }
    let text = NSAttributedString(string: emoji, attributes: [.font: UIFont.systemFont(ofSize: spot.size * side)])
    let size = text.size()
    let cg = context.cgContext
    cg.translateBy(x: spot.x * side, y: spot.y * side)
    cg.rotate(by: spot.angle * .pi / 180)
    text.draw(at: CGPoint(x: -size.width / 2, y: -size.height / 2))
  }
  // A quarter of a PNG's size. The widgets need iOS 17, which writes it; before that nobody reads these.
  if #available(iOS 17.0, *) { return drawn.heicData() }
  return nil
}
