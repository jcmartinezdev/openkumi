// The app's part in what was shared. iOS goes on sending when the sheet is closed, and then tells the
// app how it ended, starting it for that if it has to. What did not arrive is the app's to send.
import UIKit

final class Deliveries: NSObject, URLSessionDataDelegate {
  static let shared = Deliveries()

  /** Called when something turns out to be left for the app to send. */
  var onLeft: (() -> Void)?

  private var sessions: [String: URLSession] = [:]
  private var heard: [String: Data] = [:]
  private var finished: [String: () -> Void] = [:]
  /** How much of each had gone when it was last looked at, and since when it has been that much. */
  private var gone: [String: (bytes: Int64, since: Date)] = [:]
  /** One that has not moved for so long is not waited for: the app may reach the computer another way. It is there once, whoever gets it there. */
  private static let stuck = 10.0
  /** And so long after it was shared, when how far it is cannot be seen. */
  private static let unseen = 120.0

  /** What is left for the app to send, and whether iOS is still sending something. `tag` is the phone's name at the computer it is paired with now. */
  @MainActor func left(_ tag: String) async -> (kept: [Kept], busy: Bool) {
    var left: [Kept] = []
    var busy = false
    for id in Shelf.all() {
      guard let kept = Shelf.read(id) else {
        // Being written down, or never finished: the sheet was ended in the middle.
        if let changed = Shelf.changed(id), Date.now.timeIntervalSince(changed) > 3600 { Shelf.remove(id) }
        continue
      }
      // It was for a computer the phone has left.
      guard kept.tag == tag else {
        drop(id)
        continue
      }
      if Shelf.isSealed(id), await moving(id, since: kept.written) {
        busy = true
        continue
      }
      // It may have arrived in the meantime.
      if Shelf.read(id) != nil { left.append(kept) }
    }
    return (left.sorted { $0.written < $1.written }, busy)
  }

  /** Whether iOS is sending this one, and gets on with it. */
  @MainActor private func moving(_ id: String, since written: Date) async -> Bool {
    let session = session(id)
    if let task = await session.allTasks.first(where: { $0.state == .running || $0.state == .suspended }) {
      let sent = task.countOfBytesSent
      if gone[id]?.bytes != sent { gone[id] = (sent, .now) }
      return Date.now.timeIntervalSince(gone[id]!.since) < Self.stuck
    }
    // It is done, and the app hears how it ended in a moment. Or the closed sheet is still running:
    // iOS lets one program at a time look after what it sends, and does not tell the other one.
    try? await Task.sleep(nanoseconds: 100_000_000)
    if sessions[id] === session {
      sessions[id] = nil
      session.finishTasksAndInvalidate()
    }
    return Shelf.isSealed(id) && Date.now.timeIntervalSince(written) < Self.unseen
  }

  /** It arrived, or the app has it, or it is wanted no more. */
  func drop(_ id: String) {
    sessions.removeValue(forKey: id)?.invalidateAndCancel()
    gone[id] = nil
    Shelf.remove(id)
  }

  func dropAll() { Shelf.all().forEach(drop) }

  private func session(_ id: String) -> URLSession {
    if let there = sessions[id] { return there }
    let session = URLSession(configuration: Sending.configuration(id), delegate: self, delegateQueue: .main)
    sessions[id] = session
    return session
  }

  /** iOS has sent one, or given up on it, and wants to hear when the app has taken note. */
  func ended(_ name: String, done: @escaping () -> Void) -> Bool {
    guard let id = Sending.id(ofSession: name) else { return false }
    finished[id] = done
    _ = session(id)
    return true
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    guard let id = session.configuration.identifier.flatMap(Sending.id(ofSession:)) else { return }
    heard[id, default: Data()].append(data)
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard let id = session.configuration.identifier.flatMap(Sending.id(ofSession:)), sessions[id] === session else { return }
    let outcome = Sending.outcome(id, task.response, heard.removeValue(forKey: id) ?? Data())
    sessions[id] = nil
    gone[id] = nil
    session.finishTasksAndInvalidate()
    Shelf.ended(id, taken: outcome.taken)
    if Shelf.read(id) != nil { onLeft?() }
  }

  func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    guard let id = session.configuration.identifier.flatMap(Sending.id(ofSession:)) else { return }
    finished.removeValue(forKey: id)?()
  }
}
