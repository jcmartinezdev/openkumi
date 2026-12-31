// What the computer tells the widgets: `WidgetState` in packages/shared/src/types.ts.
import Foundation

struct WidgetState: Codable {
  struct Bot: Codable {
    var id: String
    var name: String
    var emoji: String
    var formerIds: [String]?
    var hidden: Bool?
  }

  struct Artifact: Codable {
    var id: String
    var botId: String
    var title: String
    /** Minutes between reads. Zero is by hand only. */
    var every: Int
    /** In milliseconds since 1970, as every time from the computer. */
    var refreshed: Double
    var glance: Glance?
    var failed: Bool?
  }

  struct Automation: Codable {
    var id: String
    var botId: String
    var title: String
    var lastRunAt: Double?
    var lastStatus: String?
  }

  var main: String
  var bots: [Bot]
  var artifacts: [Artifact]
  var automations: [Automation]

  /** A bot by its id, or by one it had before: a widget set up then names it that way. */
  func bot(_ id: String) -> Bot? {
    bots.first { $0.id == id } ?? bots.first { $0.formerIds?.contains(id) == true }
  }
}

/** The one number an artifact leads with: `ArtifactGlance` in packages/shared/src/artifacts.ts. */
struct Glance: Codable {
  var label: String
  var value: Double
  var previous: Double?
  var series: [Double]?
  /** "line" or "bars". */
  var chart: String?
  /** Which way is good news: "up" or "down". */
  var better: String?
  var prefix: String?
  var suffix: String?
  /** How many of the last values the number is about. */
  var recent: Int?
}

extension Date {
  init(milliseconds: Double) { self.init(timeIntervalSince1970: milliseconds / 1000) }
}
