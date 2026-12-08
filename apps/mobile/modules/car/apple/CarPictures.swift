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
 *
 * `tight` leaves out the empty room around the bot (kept in the app's square for hats and ears that
 * other bots have), and the picture takes the bot's own shape, `side` points at its longest. The
 * call's screen wants this: CarPlay gives its picture a height of its own (some 40 to 90 points,
 * from the height of the car's screen), whatever size it is handed, and a width that follows the
 * picture's shape, so the bot is only as tall there as it is in its picture.
 */
func drawPicture(_ image: UIImage?, spot: EmojiSpot?, emoji: String, side: CGFloat, tight: Bool = false) -> UIImage? {
  if image == nil && emoji.isEmpty { return nil }
  // The picture's shape (the app's are square; one kept already tight is not), the part of it shown,
  // as shares of its width and height, and so how many points the whole picture takes.
  let shape = image.map { $0.size.width > 0 && $0.size.height > 0 ? $0.size : CGSize(width: 1, height: 1) } ?? CGSize(width: 1, height: 1)
  let part = (tight ? image.flatMap(drawnPart) : nil) ?? CGRect(x: 0, y: 0, width: 1, height: 1)
  let scale = side / max(part.width * shape.width, part.height * shape.height)
  let whole = CGSize(width: shape.width * scale, height: shape.height * scale)
  let box = CGSize(width: (part.width * whole.width).rounded(), height: (part.height * whole.height).rounded())
  let format = UIGraphicsImageRendererFormat()
  format.scale = 3
  format.opaque = false
  return UIGraphicsImageRenderer(size: box, format: format).image { context in
    context.cgContext.translateBy(x: -part.minX * whole.width, y: -part.minY * whole.height)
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
      return put(emoji, at: CGPoint(x: whole.width / 2, y: whole.height / 2), size: whole.width * 0.78, angle: 0)
    }
    image.draw(in: CGRect(origin: .zero, size: whole))
    if let spot, !emoji.isEmpty {
      put(emoji, at: CGPoint(x: spot.x * whole.width, y: spot.y * whole.height), size: spot.size * whole.width, angle: spot.angle)
    }
  }
}

/**
 * Where a picture has anything drawn on it, as shares of its width and height, with a little room
 * around so its soft edges are kept. None when nothing is drawn, or it cannot be read.
 */
func drawnPart(_ image: UIImage) -> CGRect? {
  guard let cg = image.cgImage, cg.width > 0, cg.height > 0 else { return nil }
  let width = cg.width, height = cg.height
  var pixels = [UInt8](repeating: 0, count: width * height * 4)
  let read = pixels.withUnsafeMutableBytes { bytes -> Bool in
    guard let context = CGContext(data: bytes.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
    context.draw(cg, in: CGRect(x: 0, y: 0, width: width, height: height))
    return true
  }
  guard read else { return nil }
  // Rows run top to bottom here, as in the picture; a pixel's fourth byte is how much of it is drawn.
  var left = width, right = -1, top = height, bottom = -1
  for y in 0..<height {
    for x in 0..<width where pixels[(y * width + x) * 4 + 3] > 8 {
      left = min(left, x)
      right = max(right, x)
      top = min(top, y)
      bottom = max(bottom, y)
    }
  }
  guard right >= left, bottom >= top else { return nil }
  let room = 0.015
  let x = max(0, Double(left) / Double(width) - room), y = max(0, Double(top) / Double(height) - room)
  return CGRect(x: x, y: y, width: min(1, Double(right + 1) / Double(width) + room) - x, height: min(1, Double(bottom + 1) / Double(height) + room) - y)
}

/**
 * A button's picture on the call's screen. CarPlay fills the whole button with a picture (a symbol
 * it would only draw in its own colour) and cuts it to its capsule, 84 by 45 points on every screen
 * tried, so this is that capsule's shape: a colour, and the symbol on it in another, as the buttons
 * of a call on an iPhone. `height` is the symbol's height as a share of the button's: CarPlay's own
 * symbols there are 0.36 of it. CarPlay takes a button's picture up to 50 points a side: drawn six
 * times over, it is sharp at the capsule's size all the same.
 */
func buttonPicture(_ symbol: String, color: UIColor, on fill: UIColor, height: CGFloat = 0.36) -> UIImage? {
  // The capsule's shape, near enough.
  let box = CGSize(width: 50, height: 27)
  let glyph = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 60, weight: .semibold))
  guard let glyph else { return nil }
  let format = UIGraphicsImageRendererFormat()
  format.scale = 6
  format.opaque = true
  return UIGraphicsImageRenderer(size: box, format: format).image { context in
    fill.setFill()
    context.fill(CGRect(origin: .zero, size: box))
    let fit = min(box.width * 0.6 / glyph.size.width, box.height * height / glyph.size.height)
    let size = CGSize(width: glyph.size.width * fit, height: glyph.size.height * fit)
    glyph.withTintColor(color, renderingMode: .alwaysOriginal).draw(in: CGRect(x: (box.width - size.width) / 2, y: (box.height - size.height) / 2, width: size.width, height: size.height))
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
