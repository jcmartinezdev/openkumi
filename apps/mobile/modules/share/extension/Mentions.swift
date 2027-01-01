// Who a message to a channel names: the whole names after an @, as the app finds them in a text
// written by hand (`namesIn` in packages/client/src/tags.ts).
import Foundation

func namesIn(_ text: String, _ named: [Whom.Named]) -> [Whom.Named] {
  // The longest is meant: "Chef Pro" over "Chef".
  let longest = named.sorted { $0.label.count > $1.label.count }
  let wordly: (Character) -> Bool = { $0.isLetter || $0.isNumber || $0 == "_" }
  var found: [Whom.Named] = []
  for at in text.indices where text[at] == "@" {
    // Not in an address or a package's name: me@home, site.com/@chef.
    if at > text.startIndex, case let before = text[text.index(before: at)], wordly(before) || before == "@" || before == "/" { continue }
    let rest = text[text.index(after: at)...]
    guard let one = longest.first(where: { one in
      guard let match = rest.range(of: one.label, options: [.caseInsensitive, .anchored]) else { return false }
      // Nor more of a word: "@Chefs", "@chef/tools", "@chef.io".
      let after = rest[match.upperBound...]
      guard let next = after.first else { return true }
      if wordly(next) || next == "/" { return false }
      return !((next == "-" || next == ".") && after.dropFirst().first.map { $0.isLetter || $0.isNumber } == true)
    }) else { continue }
    if !found.contains(one) { found.append(one) }
  }
  return found
}
