// An artifact's number, how it moved and its small chart, worked out as the apps do for the tiles in
// the library (packages/client/src/artifacts.ts). Only Foundation, so it can be tried on its own.
import Foundation

/**
 * The number as a tile shows it, with its unit. Long ones are shortened, such as 540K; `tight` shortens
 * sooner. A half goes to the even number, as in the app: 412.5 is 412 in both.
 */
func glanceNumber(_ glance: Glance, locale: Locale, tight: Bool = false) -> String {
  let size = abs(glance.value)
  let number: String
  if size >= (tight ? 10_000 : 100_000) {
    number = glance.value.formatted(.number.notation(.compactName).precision(.fractionLength(0...(tight && size >= 100_000 ? 0 : 1))).rounded(rule: .toNearestOrEven).locale(locale))
  } else {
    let digits = size < 10 ? 2 : size < 100 ? 1 : 0
    number = glance.value.formatted(.number.precision(.fractionLength(0...digits)).rounded(rule: .toNearestOrEven).locale(locale))
  }
  return (glance.prefix ?? "") + number + (glance.suffix ?? "")
}

struct Change {
  enum Tone { case good, bad, quiet }
  var percent: Int
  var tone: Tone
  var text: String { percent > 0 ? "▲ \(percent)%" : percent < 0 ? "▼ \(-percent)%" : "0%" }
}

/** How the number moved since the period before, and whether that is good news. None without one to compare. */
func glanceChange(_ glance: Glance) -> Change? {
  guard let previous = glance.previous, previous != 0 else { return nil }
  let moved = ((glance.value - previous) / abs(previous) * 100 + 0.5).rounded(.down)
  guard moved.isFinite, abs(moved) < 1e9 else { return nil }
  let percent = Int(moved)
  return Change(percent: percent, tone: percent == 0 ? .quiet : (percent > 0) == (glance.better != "down") ? .good : .bad)
}

struct Bar {
  var x, y, width, height: Double
  /** Below zero: it hangs, and its foot is the round one's place. */
  var down: Bool
  /** One of the values the number is about. */
  var strong: Bool
}

/** Bars from zero, up or (for values below it) down, in a box of this size. */
func glanceBars(_ values: [Double], width: Double, height: Double, recent: Int) -> [Bar] {
  let n = values.count
  guard n > 1, width > 0, height > 0 else { return [] }
  let high = max(values.max()!, 0), low = min(values.min()!, 0)
  let span = high - low == 0 ? 1 : high - low
  let zero = 4 + (high / span) * (height - 4)
  // Narrower than the app's tile: bars that would not fit with three between them get one.
  let gap = n > 40 || Double(4 * n - 3) > width ? 1.0 : 3.0
  let wide = max(1, (width - gap * Double(n - 1)) / Double(n))
  return values.enumerated().map { i, value in
    let tall = max(2, abs(value) / span * (height - 4))
    return Bar(x: Double(i) * (wide + gap), y: value < 0 ? zero : zero - tall, width: wide, height: tall, down: value < 0, strong: recent == 0 || i >= n - recent)
  }
}

/** The points of a line in a box of this size. The lowest sits a little above the foot, so the area under the line has some body. */
func glanceLine(_ values: [Double], width: Double, height: Double) -> [(x: Double, y: Double)] {
  let n = values.count
  guard n > 1, width > 0, height > 0 else { return [] }
  let low = values.min()!
  let span = values.max()! - low == 0 ? 1 : values.max()! - low
  return values.enumerated().map { i, value in
    (Double(i) / Double(n - 1) * width, 3 + (1 - (value - low) / span) * (height * 0.78 - 3))
  }
}
