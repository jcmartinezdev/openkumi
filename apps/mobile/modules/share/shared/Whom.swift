// Whom something from another app can be sent to, as the app knew them last. The app writes it down
// (app/ShareModule.swift), so that the sheet has its list at once, also with the computer asleep.
import Foundation

struct Whom: Codable {
  struct Bot: Codable, Equatable {
    var id: String
    var name: String
    /** Ids it had before: iOS may still offer it by one of them. */
    var former: [String]?
  }
  /** Someone who can be named in a channel, and how the server is told (ChannelMention in packages/shared/src/types.ts). */
  struct Named: Codable, Equatable {
    struct Mention: Codable, Equatable {
      var kind: String
      var person: String?
      var owner: String?
      var botId: String?
    }
    var label: String
    var mention: Mention
    /** One of the person's own bots: naming it sets it to work. */
    var wakes: Bool
  }
  struct Channel: Codable, Equatable {
    var id: String
    var name: String
    var named: [Named]
  }
  /** The phone's name at the computer these are on: with another one since, they are nobody. */
  var tag: String
  /** What the phone calls that computer. */
  var computer: String
  /** The main assistant first, then the others in the order the app lists them. */
  var bots: [Bot]
  /** The ids of the others that were talked with last, the newest first. */
  var recent: [String]
  var channels: [Channel]

  private static let file = sharedFolder?.appendingPathComponent("whom.json")

  static func read(_ tag: String) -> Whom? {
    guard let whom = file.flatMap({ try? Data(contentsOf: $0) }).flatMap({ try? JSONDecoder().decode(Whom.self, from: $0) }) else { return nil }
    return whom.tag == tag ? whom : nil
  }
  func write() throws {
    guard let file = Self.file else { throw CocoaError(.fileNoSuchFile) }
    try JSONEncoder().encode(self).write(to: file, options: .atomic)
  }
  static func forget() { if let file { try? FileManager.default.removeItem(at: file) } }
}
