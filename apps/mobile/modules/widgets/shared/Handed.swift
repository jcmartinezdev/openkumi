// What the app hands its widgets and its share sheet (modules/share): how to reach the computer it is
// paired with, and what each bot looks like. Each of them is a program of its own, with files of its
// own, so it goes through a part of the phone's keychain that only the app and they can open
// (modules/shell/program.js names it in all). The key a phone reaches its computer with is a secret,
// and the keychain is where the app keeps it too.
//
// Built into all of them: the app writes (app/WidgetsModule.swift), the others read.
import Foundation
import Security

/** The computer the phone is paired with, as the widgets need to know it. */
struct Paired: Codable, Equatable {
  /** An address of the computer, and how long it is given to answer, in seconds. */
  struct Address: Codable, Equatable {
    var url: String
    var patience: Double
  }

  var key: String
  /** The server's own id, once known: another one answering at one of the addresses is not it. */
  var serverId: String?
  /** In the order they are tried. The app leaves out those the key may not be sent to. */
  var addresses: [Address]
  /** The language the app is in, and the one it writes numbers and times in ("en-US", "es-MX"). */
  var language: String
  var locale: String
  /**
   * Goes with a widget's tap that has the microphone listen (a call, a message to speak), so the app
   * can tell it from a link in a web page, which anyone can write. Made on this phone, for this pairing.
   */
  var pass: String
}

/** What a bot looks like. Its emoji is on the pictures already. */
struct Drawn: Codable, Equatable {
  /** The colour of its body, which its charts take: #rrggbb. */
  var color: String
  /** Its head, as lists show it, and all of it. */
  var head: Data?
  var whole: Data?
}

/** The part of the keychain the app and its widgets share. */
enum Handed {
  private static let service = "ai.openkumi.widgets"
  private static let paired = "paired"
  private static let bot = "bot:"
  /** The name of the shared part, which the build puts in front of with the team's own prefix. */
  private static let group = Bundle.main.object(forInfoDictionaryKey: "OpenKumiSharedKeychain") as? String

  private static func item(_ account: String? = nil) -> [CFString: Any] {
    var query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service]
    if let group { query[kSecAttrAccessGroup] = group }
    if let account { query[kSecAttrAccount] = account }
    return query
  }

  private static func read<T: Decodable>(_ type: T.Type, _ account: String) -> T? {
    var query = item(account)
    query[kSecReturnData] = true
    var found: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
    return try? PropertyListDecoder().decode(type, from: data)
  }

  /** `label` is a word on the item that can be read without its content. */
  @discardableResult
  private static func write(_ value: some Encodable, _ account: String, label: String = "") -> OSStatus {
    let encoder = PropertyListEncoder()
    encoder.outputFormat = .binary
    guard let data = try? encoder.encode(value) else { return errSecParam }
    // Widgets are drawn while the phone is locked, too. A copy on another phone would be of no use: the app there makes its own.
    let content: [CFString: Any] = [kSecValueData: data, kSecAttrLabel: label, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
    let status = SecItemUpdate(item(account) as CFDictionary, content as CFDictionary)
    if status != errSecItemNotFound { return status }
    return SecItemAdd(item(account).merging(content) { $1 } as CFDictionary, nil)
  }

  static func readPaired() -> Paired? { read(Paired.self, paired) }
  static func write(_ value: Paired) -> OSStatus { write(value, paired) }

  static func readBot(_ id: String) -> Drawn? { read(Drawn.self, bot + id) }
  static func write(_ value: Drawn, bot id: String, label: String) -> OSStatus { write(value, bot + id, label: label) }
  static func forgetBot(_ id: String) { SecItemDelete(item(bot + id) as CFDictionary) }

  /** The bots there are pictures of, each with the label it was written with. */
  static func bots() -> [String: String] {
    var query = item()
    query[kSecReturnAttributes] = true
    query[kSecMatchLimit] = kSecMatchLimitAll
    var found: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let items = found as? [[CFString: Any]] else { return [:] }
    var bots: [String: String] = [:]
    for item in items {
      guard let account = item[kSecAttrAccount] as? String, account.hasPrefix(bot) else { continue }
      bots[String(account.dropFirst(bot.count))] = item[kSecAttrLabel] as? String ?? ""
    }
    return bots
  }

  /** The phone has left the computer: nothing of it stays. */
  @discardableResult
  static func forgetAll() -> OSStatus { SecItemDelete(item() as CFDictionary) }
}
