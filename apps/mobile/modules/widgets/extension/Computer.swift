// Reaching the computer, as the app does (packages/client/src/addresses.ts): whatever answers at one
// of its addresses is asked who it is without being sent the key, and has to sign a value made up
// here with the key's hash, which only that computer and this phone know. Only then is it sent the key.
import CryptoKit
import Foundation

enum Trouble: Error {
  /** The app has not handed over a computer: it is not paired, or was not opened since it has widgets. */
  case unpaired
  /** Nothing that is the computer answers. */
  case unreachable
  /** The computer no longer lets this phone in. */
  case refused
  /** The OpenKumi there is from before widgets. */
  case older
  /** It answered, and said no: why, in its words. */
  case said(String)
}

extension Paired {
  /** What only the computer and this phone know: the key's hash, which the computer keeps in its place. */
  var hash: String { hex(SHA256.hash(data: Data(key.utf8))) }
  /** What the phone names itself by to an address that has not shown yet that it is the computer. */
  var tag: String { hex(SHA256.hash(data: Data("device:\(hash)".utf8))) }
}

struct Computer {
  let paired: Paired

  /** Nothing is kept of what goes over it: no cookies, no copies. Sending on elsewhere is refused. */
  private static let line: URLSession = {
    let set = URLSessionConfiguration.ephemeral
    set.timeoutIntervalForRequest = 12
    set.timeoutIntervalForResource = 20
    set.waitsForConnectivity = false
    set.httpShouldSetCookies = false
    set.urlCache = nil
    return URLSession(configuration: set, delegate: StaysPut(), delegateQueue: nil)
  }()

  /** How long the addresses before one where the computer answered are waited for: HEAD_START in addresses.ts. */
  private static let headStart = Duration.milliseconds(700)

  func ask(_ method: String, _ path: String) async throws -> Data {
    let address = try await reach()
    guard let url = URL(string: address + path) else { throw Trouble.unreachable }
    var request = URLRequest(url: url)
    request.httpMethod = method
    request.setValue("Bearer \(paired.key)", forHTTPHeaderField: "Authorization")
    if method == "POST" {
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.httpBody = Data("{}".utf8)
    }
    guard let (data, response) = try? await Self.line.data(for: request), let status = (response as? HTTPURLResponse)?.statusCode else { throw Trouble.unreachable }
    switch status {
    case 200..<300: return data
    case 401, 403: throw Trouble.refused
    default:
      struct Said: Decodable { var error: String? }
      let why = (try? JSONDecoder().decode(Said.self, from: data))?.error
      if status == 404 && method == "GET" { throw Trouble.older }
      throw why.map(Trouble.said) ?? Trouble.unreachable
    }
  }

  private enum Answer { case itself, refused, no, late }

  /** Asks every address at once, and gives the first, in their order, where the computer answered, as soon as the ones before it have answered too or had their head start. */
  func reach() async throws -> String {
    let urls = paired.addresses
    return try await withThrowingTaskGroup(of: (Int, Answer).self) { group in
      defer { group.cancelAll() }
      for (i, address) in urls.enumerated() { group.addTask { (i, await probe(address)) } }
      group.addTask {
        try? await Task.sleep(for: Self.headStart)
        return (-1, .late)
      }
      var heard: [Int: Answer] = [:]
      var late = false
      for try await (i, answer) in group {
        if i < 0 { late = true } else { heard[i] = answer }
        if let first = urls.indices.first(where: { heard[$0] == .itself }), late || (0..<first).allSatisfy({ heard[$0] != nil }) { return urls[first].url }
        if heard.count == urls.count { break }
      }
      throw heard.values.contains(.refused) ? Trouble.refused : Trouble.unreachable
    }
  }

  private struct Hello: Decodable {
    struct Device: Decodable {
      var known: Bool?
      var proof: String?
    }
    var app: String?
    var id: String?
    var device: Device?
  }

  private func probe(_ address: Paired.Address) async -> Answer {
    let challenge = SymmetricKey(size: .bits128).withUnsafeBytes { hex($0) }
    guard let url = URL(string: "\(address.url)/api/hello?challenge=\(challenge)&device=\(paired.tag)") else { return .no }
    var request = URLRequest(url: url)
    request.timeoutInterval = address.patience
    guard let (data, response) = try? await Self.line.data(for: request), (response as? HTTPURLResponse)?.statusCode == 200,
          let said = try? JSONDecoder().decode(Hello.self, from: data), said.app == "openkumi" || said.app == "open-bot", let id = said.id, let device = said.device else { return .no }
    if let known = paired.serverId, known != id { return .no }
    guard device.known == true else { return .refused }
    // Says it knows this phone, but cannot sign with the key's hash: it is not the computer.
    guard let proof = device.proof.flatMap(bytes) else { return .no }
    return HMAC<SHA256>.isValidAuthenticationCode(proof, authenticating: Data("server:\(id):\(challenge)".utf8), using: SymmetricKey(data: Data(paired.hash.utf8))) ? .itself : .no
  }
}

/** Whatever is at an address has to answer for itself: sent on to the real computer, it would come back with that one's proof. */
private final class StaysPut: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }
}

private func hex(_ bytes: some Sequence<UInt8>) -> String { bytes.map { String(format: "%02x", $0) }.joined() }

private func bytes(_ hex: String) -> Data? {
  guard hex.count == 64 else { return nil }
  var data = Data()
  var at = hex.startIndex
  while at < hex.endIndex {
    let next = hex.index(at, offsetBy: 2)
    guard let byte = UInt8(hex[at..<next], radix: 16) else { return nil }
    data.append(byte)
    at = next
  }
  return data
}
