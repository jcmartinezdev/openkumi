// The whole of what was shared as it is sent: the message and its files in one piece, sealed.
// iOS may send it long after the sheet is closed, and again on another network, where something else
// may answer at the computer's address at home. So the phone's key does not go with it. Instead it is
// sealed with one made from the key's hash, which only the computer and this phone know: nobody else
// can read it, or make one. The computer's side, and how it is laid out, is
// apps/server/src/parcels.ts: change both.
import CryptoKit
import Foundation

enum Parcel {
  private static let piece = 1_000_000

  /** What it is, which comes first in it: `Parcel` in packages/shared/src/types.ts. */
  private struct Header: Encodable {
    struct Message: Encodable {
      var id: String
      var text: String
      /** How long ago it was written, in milliseconds: the two clocks may differ. */
      var age: Int
      var mentions: [Whom.Named.Mention]?
    }
    struct File: Encodable {
      var name: String
      var size: Int
    }
    var to: Kept.To
    var message: Message
    var files: [File]
  }

  /** What of a parcel only the computer and this phone can make: `parcelSecret` in apps/server/src/clients.ts. */
  private static func secret(_ what: String, _ id: String, _ hash: String) -> HMAC<SHA256>.MAC {
    HMAC<SHA256>.authenticationCode(for: Data("\(what):\(id)".utf8), using: SymmetricKey(data: Data(hash.utf8)))
  }
  /** What the computer says once it has this one. */
  static func receipt(_ id: String, hash: String) -> String { secret("taken", id, hash).map { String(format: "%02x", $0) }.joined() }

  /** Seals `kept` and its `files` into one at `place`. */
  static func seal(_ kept: Kept, files: [URL], hash: String, at place: URL) throws {
    let header = try JSONEncoder().encode(Header(
      to: kept.to,
      message: .init(id: kept.id, text: kept.text, age: max(0, Int(Date.now.timeIntervalSince(kept.written) * 1000)), mentions: kept.mentions.isEmpty ? nil : kept.mentions),
      files: kept.files.map { .init(name: $0.name, size: $0.size) }
    ))
    let key = SymmetricKey(data: secret("parcel", kept.id, hash))
    FileManager.default.createFile(atPath: place.path, contents: nil)
    let out = try FileHandle(forWritingTo: place)
    defer { try? out.close() }

    var number: UInt32 = 0
    func write(_ plain: Data, last: Bool) throws {
      // Its number, and whether it is the last, so that none can be left out, moved or cut off.
      var nonce = Data(count: 12)
      nonce[0] = last ? 1 : 0
      withUnsafeBytes(of: number.bigEndian) { nonce.replaceSubrange(8..<12, with: $0) }
      number += 1
      let box = try AES.GCM.seal(plain, using: key, nonce: AES.GCM.Nonce(data: nonce))
      try out.write(contentsOf: box.ciphertext + box.tag)
    }

    var held = withUnsafeBytes(of: UInt32(header.count).bigEndian) { Data($0) } + header
    /** A full piece goes once there is more after it: only then is it not the last. */
    func flush() throws {
      while held.count > piece {
        try write(Data(held.prefix(piece)), last: false)
        held = Data(held.dropFirst(piece))
      }
    }
    try flush()
    for (file, kept) in zip(files, kept.files) {
      let from = try FileHandle(forReadingFrom: file)
      defer { try? from.close() }
      var read = 0
      while let part = try autoreleasepool(invoking: { try from.read(upToCount: piece) }), !part.isEmpty {
        read += part.count
        held.append(part)
        try autoreleasepool { try flush() }
      }
      guard read == kept.size else { throw CocoaError(.fileReadCorruptFile) }
    }
    try write(held, last: true)
  }
}
