// What a car's screen shows of the bots as pictures, apart from CarPlay itself (Car.swift): a bot's
// face drawn with its emoji, and the list of bots kept on the phone from one drive to the next.
// Only UIKit and Foundation, so it can be tried on its own.
import UIKit

/** Where the emoji goes on a picture the app handed over: the centre and the font's size as shares of its side, and its tilt in degrees. */
struct EmojiSpot: Equatable {
  var x: CGFloat
  var y: CGFloat
  var size: CGFloat
  var angle: CGFloat
}

/**
 * The picture the app drew of a bot (without its emoji: the app's drawing has none), at `side` points,
 * with the emoji put on its sign. Without a picture, the emoji alone. Sharp on any car's screen,
 * whatever the phone's own.
 */
func drawPicture(_ image: UIImage?, spot: EmojiSpot?, emoji: String, side: CGFloat) -> UIImage? {
  if image == nil && emoji.isEmpty { return nil }
  let box = CGSize(width: side, height: side)
  let format = UIGraphicsImageRendererFormat()
  format.scale = 3
  format.opaque = false
  return UIGraphicsImageRenderer(size: box, format: format).image { context in
    func put(_ emoji: String, at centre: CGPoint, size: CGFloat, angle: CGFloat) {
      let text = NSAttributedString(string: emoji, attributes: [.font: UIFont.systemFont(ofSize: size)])
      let drawn = text.size()
      let cg = context.cgContext
      cg.saveGState()
      cg.translateBy(x: centre.x, y: centre.y)
      cg.rotate(by: angle * .pi / 180)
      text.draw(at: CGPoint(x: -drawn.width / 2, y: -drawn.height / 2))
      cg.restoreGState()
    }
    guard let image else {
      return put(emoji, at: CGPoint(x: side / 2, y: side / 2), size: side * 0.78, angle: 0)
    }
    image.draw(in: CGRect(origin: .zero, size: box))
    if let spot, !emoji.isEmpty {
      put(emoji, at: CGPoint(x: spot.x * side, y: spot.y * side), size: spot.size * side, angle: spot.angle)
    }
  }
}

/** A row of the list as it is kept: what it says and its picture as drawn. */
struct KeptRow: Codable {
  var id: String
  var title: String
  /** PNG, drawn three times over. */
  var image: Data?
  /** The whole bot, as the call's screen shows it when the row is tapped: a PNG too. Not in a list kept before a tap rang. */
  var whole: Data?
}

/**
 * The list of bots a car showed last, kept on the phone so the next car shows it at once, before
 * the app has started and reached the computer. `key` says what the list was filled with
 * (Car.fill), so the app's own list, when it comes and says the same, is not filled in again.
 */
struct KeptList: Codable {
  var key: String
  var rows: [KeptRow]

  /** Where it is kept. Readable once the phone has been unlocked after it was switched on: in a car the phone is often locked. */
  static var file: URL {
    FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("car-list.json")
  }

  static func read(from file: URL = file) -> KeptList? {
    guard let data = try? Data(contentsOf: file) else { return nil }
    return try? JSONDecoder().decode(KeptList.self, from: data)
  }

  /** Writing waits its turn here, away from the car's screen. */
  private static let writing = DispatchQueue(label: "ai.openkumi.car.kept", qos: .utility)

  /** What a list holds beyond its key: which rows have their whole bot. A list is kept anew when this differs. */
  static func mark(key: String, whole: [Bool]) -> String {
    key + "\u{3}" + whole.map { $0 ? "whole" : "" }.joined(separator: "\u{1}")
  }

  var mark: String { Self.mark(key: key, whole: rows.map { $0.whole != nil }) }

  /** Keeps the rows as drawn. Their pictures are made into files where writing waits its turn, too. */
  static func keep(key: String, rows: [(id: String, title: String, image: UIImage?, whole: UIImage?)], to file: URL = file) {
    writing.async {
      let list = KeptList(key: key, rows: rows.map { KeptRow(id: $0.id, title: $0.title, image: $0.image?.pngData(), whole: $0.whole?.pngData()) })
      guard let data = try? JSONEncoder().encode(list) else { return }
      try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
      try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
  }

  static func forget(at file: URL = file) {
    writing.async { try? FileManager.default.removeItem(at: file) }
  }
}
