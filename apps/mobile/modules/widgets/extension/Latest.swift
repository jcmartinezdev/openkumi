// What the widgets show: what the computer said last, asked for again whenever iOS has a widget drawn
// anew, and kept on the phone for when the computer cannot be reached.
import CryptoKit
import Foundation

struct Shown {
  var paired: Paired?
  /** What there is to show; with `trouble`, from the time before. */
  var state: WidgetState?
  /** When the computer said it. */
  var at: Date?
  var trouble: Trouble?

  var words: Words { Words(paired) }

  /** When what is shown was heard, once it is old enough to say so: the computer is asleep, or out of reach. */
  var since: Date? { trouble != nil && at.map { $0.timeIntervalSinceNow < -3600 } == true ? at : nil }
}

actor Latest {
  static let shared = Latest()

  /** Kept in the widgets' own files, under a name that says which pairing it came with, without the key. */
  private struct Kept: Codable {
    var of: String
    var at: Date
    var state: WidgetState
  }

  private static let file = URL.applicationSupportDirectory.appending(path: "latest.json")
  private static func name(_ paired: Paired) -> String { SHA256.hash(data: Data("widgets:\(paired.key)".utf8)).map { String(format: "%02x", $0) }.joined() }

  /** On its way: every widget is drawn anew at once, and one answer does for them all. */
  private var asking: (of: String, task: Task<Shown, Never>)?
  private var last: (of: String, shown: Shown)?

  /** What the computer says now. A few seconds ago will do. */
  func shown() async -> Shown {
    guard let paired = Handed.readPaired() else {
      // Not paired any more: what was kept goes, too.
      last = nil
      Self.drop()
      return Shown(trouble: .unpaired)
    }
    let of = Self.name(paired)
    if let last, last.of == of, last.shown.trouble == nil, let at = last.shown.at, at.timeIntervalSinceNow > -5 { return last.shown }
    if let asking, asking.of == of { return await asking.task.value }
    let task = Task { await Self.ask(paired, of) }
    asking = (of, task)
    let shown = await task.value
    asking = nil
    last = (of, shown)
    return shown
  }

  /** What was heard last, without asking: for what iOS wants at once. */
  func kept() -> Shown {
    guard let paired = Handed.readPaired() else { return Shown(trouble: .unpaired) }
    let kept = Self.read(Self.name(paired))
    return Shown(paired: paired, state: kept?.state, at: kept?.at)
  }

  /** Runs an automation now. */
  func run(_ automation: String) async throws {
    guard let paired = Handed.readPaired() else { throw Trouble.unpaired }
    guard let id = automation.addingPercentEncoding(withAllowedCharacters: .alphanumerics) else { throw Trouble.unreachable }
    last = nil
    _ = try await Computer(paired: paired).ask("POST", "/api/automations/\(id)/run")
  }

  private static func drop() { try? FileManager.default.removeItem(at: file) }

  private static func read(_ of: String) -> Kept? {
    guard let data = try? Data(contentsOf: file), let kept = try? JSONDecoder().decode(Kept.self, from: data), kept.of == of else { return nil }
    return kept
  }

  private static func ask(_ paired: Paired, _ of: String) async -> Shown {
    do {
      let data = try await Computer(paired: paired).ask("GET", "/api/widgets")
      guard let state = try? JSONDecoder().decode(WidgetState.self, from: data) else { throw Trouble.unreachable }
      let kept = Kept(of: of, at: .now, state: state)
      try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
      try? JSONEncoder().encode(kept).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      return Shown(paired: paired, state: state, at: kept.at)
    } catch Trouble.unreachable {
      let kept = read(of)
      return Shown(paired: paired, state: kept?.state, at: kept?.at, trouble: .unreachable)
    } catch {
      // It answered, and there is nothing to show from it: what it said before does not stand. Nor
      // does it later, out of reach, once it has turned this phone away.
      if case Trouble.refused = error { drop() }
      return Shown(paired: paired, trouble: error as? Trouble ?? .unreachable)
    }
  }
}
