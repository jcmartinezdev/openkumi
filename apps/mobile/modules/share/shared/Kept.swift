// What was shared and has not arrived yet, in a folder that the share sheet and the app may both open
// (an App Group, plugin.js). The sheet writes it down before it sends it, so nothing is lost when it
// is closed, and takes it away once the computer has it. What is left over is the app's to send: it
// takes it into the messages it keeps until they can go (apps/mobile/src/share.ts).
//
// Built into both programs, like everything in this folder.
import Foundation

/** The folder itself. Null only in an app signed without the right to it. */
let sharedFolder: URL? = (Bundle.main.object(forInfoDictionaryKey: "OpenKumiAppGroup") as? String).flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }

/** One message as it was shared: for whom, and the files that go with it. */
struct Kept: Codable {
  struct To: Codable, Equatable {
    /** A bot or a channel, as the server calls them (OutboxTo in packages/shared/src/types.ts). */
    var kind: String
    var id: String
  }
  struct File: Codable {
    var name: String
    /** Its media type. */
    var type: String
    var size: Int
  }
  /** What the server knows it by, whoever sends it in the end and however often: it is there once. */
  var id: String
  /** The phone's name at the computer it is for. Paired with another since, it is for nobody. */
  var tag: String
  var to: To
  var text: String
  var mentions: [Whom.Named.Mention]
  var files: [File]
  var written: Date
  /** What only its computer can say once it has it (`ParcelResult` in packages/shared/src/types.ts). Anything else may answer at the address by then. */
  var receipt: String
}

enum Shelf {
  static let folder: URL? = {
    guard var folder = sharedFolder?.appendingPathComponent("waiting", isDirectory: true) else { return nil }
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    // It is on its way out: no use in a backup.
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try? folder.setResourceValues(values)
    return folder
  }()

  private static func at(_ id: String) -> URL? { folder?.appendingPathComponent(id, isDirectory: true) }
  /** Files are kept under their place in the message: a name can be anything. */
  static func file(_ id: String, _ place: Int) -> URL? { at(id)?.appendingPathComponent("file-\(place)") }
  /** The whole of it as it is sent (Parcel.swift). It is there from when the sheet starts on it until it is known how sending it ended. */
  static func sealed(_ id: String) -> URL? { at(id)?.appendingPathComponent("sealed") }
  static func isSealed(_ id: String) -> Bool { sealed(id).map { FileManager.default.fileExists(atPath: $0.path) } ?? false }

  /** Moves the files in, and writes down what they go with last: a folder without that was never finished. */
  static func keep(_ kept: Kept, files: [URL]) throws {
    guard let at = at(kept.id) else { throw CocoaError(.fileNoSuchFile) }
    try FileManager.default.createDirectory(at: at, withIntermediateDirectories: true)
    do {
      for (place, file) in files.enumerated() { try FileManager.default.moveItem(at: file, to: at.appendingPathComponent("file-\(place)")) }
      try JSONEncoder().encode(kept).write(to: at.appendingPathComponent("message.json"), options: .atomic)
    } catch {
      remove(kept.id)
      throw error
    }
  }

  static func read(_ id: String) -> Kept? {
    guard let data = at(id).flatMap({ try? Data(contentsOf: $0.appendingPathComponent("message.json")) }) else { return nil }
    return try? JSONDecoder().decode(Kept.self, from: data)
  }

  /** It was sent, or could not be: then the app is to. */
  static func ended(_ id: String, taken: Bool) {
    if taken { remove(id) } else if let sealed = sealed(id) { try? FileManager.default.removeItem(at: sealed) }
  }

  static func remove(_ id: String) {
    if let at = at(id) { try? FileManager.default.removeItem(at: at) }
  }

  /** The names of everything there, finished or not. */
  static func all() -> [String] { folder.flatMap { try? FileManager.default.contentsOfDirectory(atPath: $0.path) } ?? [] }

  /** When the folder of one was last written to. */
  static func changed(_ id: String) -> Date? { at(id).flatMap { try? $0.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate } }
}

/** iOS's way of sending while neither program runs: each message in a session of its own, which the one that is there when it ends hears of. */
enum Sending {
  private static let prefix = "ai.openkumi.share."
  static func session(_ id: String) -> String { prefix + id }
  static func id(ofSession name: String) -> String? { name.hasPrefix(prefix) ? String(name.dropFirst(prefix.count)) : nil }

  static func configuration(_ id: String) -> URLSessionConfiguration {
    let set = URLSessionConfiguration.background(withIdentifier: session(id))
    set.sharedContainerIdentifier = Bundle.main.object(forInfoDictionaryKey: "OpenKumiAppGroup") as? String
    set.isDiscretionary = false
    set.sessionSendsLaunchEvents = true
    // A hundred megabytes over a slow line. After that it is the app's to send.
    set.timeoutIntervalForResource = 30 * 60
    set.httpShouldSetCookies = false
    set.urlCache = nil
    return set
  }

  /** What the computer said became of it: `ParcelResult` in packages/shared/src/types.ts. */
  struct Answer: Decodable {
    struct One: Decodable {
      var state: String
      var reason: String?
      var receipt: String?
    }
    var results: [One]
  }

  /** Whether the one with this name has arrived; if not, why not, when the computer says. */
  static func outcome(_ id: String, _ response: URLResponse?, _ data: Data) -> (taken: Bool, reason: String?) {
    guard (response as? HTTPURLResponse)?.statusCode == 200, let one = (try? JSONDecoder().decode(Answer.self, from: data))?.results.first else { return (false, nil) }
    return (one.state == "taken" && one.receipt != nil && one.receipt == Shelf.read(id)?.receipt, one.state == "refused" ? one.reason : nil)
  }
}
