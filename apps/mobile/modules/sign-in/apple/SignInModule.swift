// Waiting on the iPhone itself for a sign-in that comes back to it. Some services (Google) send the
// browser back from their sign-in only to the device that browser is on, at a port the app picks
// (http://127.0.0.1:<port>/). So while their page is open over the app, the app waits there, the
// way the desktop app does on a computer (apps/desktop/src/main.ts), and hands the address the
// browser came back to to the computer running OpenKumi, which finishes the sign-in
// (src/superpowers.ts).
//
// It listens on the phone's own loopback address alone: nothing on the network can reach it, and
// iOS has nothing to ask about the local network for it. Anything on the phone can knock there, so
// only what carries the value (`state`) of the sign-in the app waits for is taken, and only once;
// whether it is good is then the computer's to tell.
import Darwin
import ExpoModulesCore
import Foundation

/** How long a sign-in may take to come back before the phone stops waiting for it. */
private let waitsFor: TimeInterval = 15 * 60
/** The most of a browser's request that is read: its first line and its headers. */
private let most = 16 * 1024

public class SignInModule: Module {
  /** Everything below is done here, one thing at a time. */
  private let queue = DispatchQueue(label: "ai.openkumi.sign-in")
  /** Where it waits, while it does: the socket, what hears it knocked at, and when it stops by itself. */
  private var socket: Int32 = -1
  private var source: DispatchSourceRead?
  private var timer: DispatchWorkItem?
  private var address = ""
  /** The sign-in it waits for: its `state`, the page the browser is answered with, and who is told it came back. */
  private var expected = ""
  private var page = ""
  private var answered: Promise?

  public func definition() -> ModuleDefinition {
    Name("OpenKumiSignIn")

    // Starts waiting at a port of the phone's own, and gives where: http://127.0.0.1:<port>/. Where it
    // waited before is given up: one sign-in at a time.
    AsyncFunction("listen") { (promise: Promise) in
      self.queue.async {
        self.stop()
        do {
          try self.open()
          promise.resolve(self.address)
        } catch {
          promise.reject("ERR_LISTEN", "The phone could not wait for the sign-in to come back (\(error.localizedDescription)).")
        }
      }
    }

    // Waits for the way back of the sign-in whose `state` this is, and answers the browser with
    // `page`. Resolves with the address it came back to, all of it, or with nothing once given up.
    AsyncFunction("wait") { (state: String, page: String, promise: Promise) in
      self.queue.async {
        self.answered?.resolve()
        self.answered = nil
        guard self.socket >= 0, (16...200).contains(state.count) else { return promise.resolve() }
        self.expected = state
        self.page = page
        self.answered = promise
      }
    }

    // Stops waiting: the sign-in was given up, or is done.
    Function("stop") {
      self.queue.async { self.stop() }
    }

    OnDestroy {
      self.queue.async { self.stop() }
    }
  }

  private func open() throws {
    let fd = Darwin.socket(AF_INET, SOCK_STREAM, 0)
    guard fd >= 0 else { throw Failed.now("socket") }
    var here = sockaddr_in()
    here.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
    here.sin_family = sa_family_t(AF_INET)
    // Any free port, on this phone alone.
    here.sin_port = 0
    here.sin_addr.s_addr = inet_addr("127.0.0.1")
    let size = socklen_t(MemoryLayout<sockaddr_in>.size)
    let bound = withUnsafePointer(to: &here) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { Darwin.bind(fd, $0, size) } }
    guard bound == 0, Darwin.listen(fd, 8) == 0 else {
      let failed = Failed.now("bind")
      Darwin.close(fd)
      throw failed
    }
    var named = sockaddr_in()
    var length = size
    let gotName = withUnsafeMutablePointer(to: &named) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { getsockname(fd, $0, &length) } }
    guard gotName == 0 else {
      let failed = Failed.now("getsockname")
      Darwin.close(fd)
      throw failed
    }
    _ = fcntl(fd, F_SETFL, fcntl(fd, F_GETFL) | O_NONBLOCK)
    let source = DispatchSource.makeReadSource(fileDescriptor: fd, queue: queue)
    source.setEventHandler { [weak self] in self?.accepting(fd) }
    source.setCancelHandler { Darwin.close(fd) }
    source.resume()
    socket = fd
    self.source = source
    address = "http://127.0.0.1:\(UInt16(bigEndian: named.sin_port))/"
    let timer = DispatchWorkItem { [weak self] in self?.stop() }
    queue.asyncAfter(deadline: .now() + waitsFor, execute: timer)
    self.timer = timer
  }

  /** Someone knocked: each is read apart, briefly, then answered here. */
  private func accepting(_ fd: Int32) {
    while true {
      let client = Darwin.accept(fd, nil, nil)
      // None left to take.
      guard client >= 0 else { return }
      // Read and written plainly, for a few seconds at most, and never ending the app if the browser has gone.
      _ = fcntl(client, F_SETFL, fcntl(client, F_GETFL) & ~O_NONBLOCK)
      var on: Int32 = 1
      setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
      var briefly = timeval(tv_sec: 5, tv_usec: 0)
      setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, &briefly, socklen_t(MemoryLayout<timeval>.size))
      setsockopt(client, SOL_SOCKET, SO_SNDTIMEO, &briefly, socklen_t(MemoryLayout<timeval>.size))
      DispatchQueue.global(qos: .userInitiated).async { [weak self] in
        let line = firstLine(client)
        guard let self else {
          Darwin.close(client)
          return
        }
        self.queue.async { self.answer(client, line) }
      }
    }
  }

  /** Answers one request: the page, for the way back of the sign-in it waits for, once; nothing for anything else. */
  private func answer(_ client: Int32, _ line: String?) {
    defer {
      Darwin.shutdown(client, SHUT_WR)
      Darwin.close(client)
    }
    // As in "GET /?state=…&code=… HTTP/1.1": its own page, with that sign-in's value.
    let parts = line?.split(separator: " ", omittingEmptySubsequences: false) ?? []
    guard socket >= 0, let told = answered, !expected.isEmpty, parts.count == 3, parts[0] == "GET", parts[1].hasPrefix("/?"),
          URLComponents(string: "http://127.0.0.1\(parts[1])")?.queryItems?.first(where: { $0.name == "state" })?.value == expected
    else { return respond(client, status: "404 Not Found", body: "") }
    respond(client, status: "200 OK", body: page)
    let back: String = address + parts[1].dropFirst()
    answered = nil
    told.resolve(back)
    stop()
  }

  private func stop() {
    timer?.cancel()
    timer = nil
    // Closes the socket.
    source?.cancel()
    source = nil
    socket = -1
    address = ""
    expected = ""
    page = ""
    answered?.resolve()
    answered = nil
  }
}

/** What went wrong with the socket, as the system says it. */
private struct Failed: LocalizedError {
  let errorDescription: String?
  static func now(_ what: String) -> Failed { Failed(errorDescription: "\(what): \(String(cString: strerror(errno)))") }
}

/** The first line of what a browser asked, read to the end of its headers (left unread, closing would cut the answer short). */
private func firstLine(_ client: Int32) -> String? {
  var got = [UInt8]()
  var chunk = [UInt8](repeating: 0, count: 4096)
  let end: [UInt8] = [13, 10, 13, 10]
  while got.count < most {
    let read = Darwin.read(client, &chunk, chunk.count)
    guard read > 0 else { break }
    got.append(contentsOf: chunk[0..<read])
    if got.count >= 4, (0...(got.count - 4)).contains(where: { got[$0..<($0 + 4)].elementsEqual(end) }) { break }
  }
  guard let line = String(decoding: got, as: UTF8.self).components(separatedBy: "\r\n").first, !line.isEmpty else { return nil }
  return line
}

/** Writes a whole answer, and nothing after it. */
private func respond(_ client: Int32, status: String, body: String) {
  let content = Array(body.utf8)
  let head = "HTTP/1.1 \(status)\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Length: \(content.count)\r\nConnection: close\r\n\r\n"
  let all = Array(head.utf8) + content
  var sent = 0
  while sent < all.count {
    let wrote = all[sent...].withUnsafeBytes { Darwin.write(client, $0.baseAddress, $0.count) }
    guard wrote > 0 else { return }
    sent += wrote
  }
}
