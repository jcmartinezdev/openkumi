// What the sheet knows and does: what was shared, for whom, and sending it. What is sent is written
// down first, in the folder the app may open too (shared/Kept.swift), then handed to iOS, which goes
// on with it when the sheet is closed. The sheet waits to see it arrive, as long as it is open.
import Foundation
import Intents
import Observation

@MainActor @Observable final class Share {
  enum Target: Hashable {
    case bot(String)
    case channel(String)
  }
  enum Stage: Equatable {
    /** The phone has no computer, or the app was not opened since it has a share sheet. */
    case unpaired, unknown
    /** The computer no longer lets this phone in. */
    case refused
    case writing
    case sending
    case sent
    /** It is the app's to send. Why it did not go, when the computer said. */
    case kept(String?)
    /** It could not even be written down. */
    case failed
  }

  let words: Words
  let whom: Whom?
  private let paired: Paired?
  private(set) var things: [Thing] = []
  /** The files that go, when more were shared than one message takes, in the order they were picked. */
  private(set) var picked: [UUID] = []
  var target: Target
  var text = ""
  private(set) var stage = Stage.writing
  /** Whether the computer answered: not known yet, yes, or no. */
  private(set) var reached: Bool?
  /** How much of it has gone, of 1. */
  private(set) var progress = 0.0
  private(set) var weight = 0

  @ObservationIgnored private let reader = Reader()
  @ObservationIgnored private var address: Task<String?, Never>?
  @ObservationIgnored private var upload: Upload?
  /** Until it is handed to iOS, the sheet is not to go: iOS could not go on with it, and what is not written down yet would be lost. */
  private(set) var holding = false
  @ObservationIgnored private var handing: Task<Void, Never>?
  @ObservationIgnored private let leave: () -> Void

  /** `asked` is the bot tapped in iOS's own row of people. */
  init(_ items: [NSExtensionItem], asked: String?, leave: @escaping () -> Void) {
    paired = Handed.readPaired()
    whom = paired.flatMap { Whom.read($0.tag) }
    words = Words(paired)
    self.leave = leave
    let bots = whom?.bots ?? []
    let wanted = asked.flatMap { asked in bots.first { $0.id == asked } ?? bots.first { $0.former?.contains(asked) == true } }
    target = .bot((wanted ?? bots.first)?.id ?? "")
    if paired == nil { stage = .unpaired } else if bots.isEmpty || sharedFolder == nil { stage = .unknown }
    guard stage == .writing else { return }
    look()
    let found = items.flatMap { item in (item.attachments ?? []).map { ($0, item.attributedTitle?.string ?? item.attributedContentText?.string) } }
    things = found.map { _ in Thing() }
    let ids = things.map(\.id)
    Task {
      // One at a time: a sheet like this one gets little memory, and a photo takes a lot for a moment.
      for (i, (provider, title)) in found.enumerated() {
        let thing = await reader.read(provider, title: title)
        guard let at = things.firstIndex(where: { $0.id == ids[i] }) else { continue }
        things[at].what = thing.what
        things[at].look = thing.look
        things[at].picture = thing.picture
      }
      settle(items)
    }
  }

  /** Once all is read: an app may say a text beside what it shares, or the same thing twice over. */
  private func settle(_ items: [NSExtensionItem]) {
    var links: Set<URL> = []
    var texts: Set<String> = []
    things.removeAll { thing in
      switch thing.what {
      case .link(let url, _): !links.insert(url).inserted
      case .text(let text): !texts.insert(text).inserted
      default: false
      }
    }
    if things.isEmpty, let said = items.compactMap({ $0.attributedContentText?.string.trimmed }).first(where: { !$0.isEmpty }) { things = [Reader.said(said)] }
    // A page whose title an app gives as a text of its own.
    if let at = things.firstIndex(where: { if case .link(_, nil) = $0.what { true } else { false } }), case .link(let url, _) = things[at].what,
       let named = things.firstIndex(where: { if case .text(let text) = $0.what { text.count <= 300 && !text.contains("\n") && !text.contains("://") } else { false } }), case .text(let title) = things[named].what {
      things[at].what = .link(url, title: title)
      things.remove(at: named)
    }
    picked = Array(files.map(\.id).prefix(Limits.files))
  }

  /** Asks whether the computer answers, and where. */
  private func look() {
    guard let paired else { return }
    address = Task {
      do {
        let found = try await Computer(paired: paired).reach()
        reached = true
        return found
      } catch {
        if case Trouble.refused = error { stage = .refused } else { reached = false }
        return nil
      }
    }
  }

  // ---- what goes

  var files: [Thing] { things.filter(\.isFile) }
  var tooMany: Bool { files.count > Limits.files }
  var going: [Thing] { things.filter { !$0.isFile } + (tooMany ? picked.compactMap { id in files.first { $0.id == id } } : files) }
  var tooLarge: [Thing] { going.filter(\.tooLarge) }
  /** Which ten of more files go is only known once all of them are read. */
  private var reading: Bool { things.contains { if case .loading = $0.what { true } else { false } } }
  var ready: Bool {
    !reading && !going.isEmpty && tooLarge.isEmpty && !going.contains { if case .failed = $0.what { true } else { false } }
  }

  func remove(_ id: UUID) {
    things.removeAll { $0.id == id }
    picked.removeAll { $0 == id }
  }

  /** Takes a file in or out; one more than fit takes the place of the last one taken in. */
  func pick(_ id: UUID) {
    if reading { return }
    if picked.contains(id) { return picked.removeAll { $0 == id } }
    if picked.count == Limits.files { picked.removeLast() }
    picked.append(id)
  }

  var bot: Whom.Bot? { if case .bot(let id) = target { whom?.bots.first { $0.id == id } } else { nil } }
  var channel: Whom.Channel? { if case .channel(let id) = target { whom?.channels.first { $0.id == id } } else { nil } }
  /** The bot's name, or the channel's with its #. */
  var name: String { bot?.name ?? channel.map { "#\($0.name)" } ?? "" }
  /** Whom a message to a channel names, and sets to work. */
  var named: [Whom.Named] { channel.map { namesIn(text, $0.named) } ?? [] }

  /** The words, then what was shared in words: a text as it is, a page by its title and address. */
  private func message(_ spilled: inout [String], room: Int) -> String {
    var parts = [text.trimmed]
    for thing in things {
      switch thing.what {
      case .text(let said): if said.count > Limits.text, spilled.count < room { spilled.append(said) } else { parts.append(said) }
      case .link(let url, let title): parts.append([title, url.absoluteString].compactMap { $0 }.joined(separator: "\n"))
      default: break
      }
    }
    return parts.filter { !$0.isEmpty }.joined(separator: "\n\n")
  }

  // ---- sending it

  func send() {
    guard stage == .writing, ready, let paired else { return }
    stage = .sending
    holding = true
    handing = Task {
      await hand(paired)
      holding = false
    }
  }

  private func hand(_ paired: Paired) async {
    var spilled: [String] = []
    var files: [(url: URL, file: Kept.File)] = going.compactMap { if case .file(let url, let name, let type, let size) = $0.what { (url, Kept.File(name: name, type: type, size: size)) } else { nil } }
    let text = message(&spilled, room: Limits.files - files.count)
    for said in spilled {
      let url = reader.folder.appendingPathComponent(UUID().uuidString)
      guard (try? Data(said.utf8).write(to: url)) != nil else { return stage = .failed }
      files.append((url, Kept.File(name: "Text.txt", type: "text/plain", size: said.utf8.count)))
    }
    // Each by a name of its own: in a channel's files one would take the other's place.
    var names: Set<String> = []
    for i in files.indices { files[i].file.name = free(files[i].file.name, &names) }
    let to: Kept.To = switch target {
    case .bot(let id): Kept.To(kind: "bot", id: id)
    case .channel(let id): Kept.To(kind: "channel", id: id)
    }
    let id = UUID().uuidString.lowercased()
    let kept = Kept(id: id, tag: paired.tag, to: to, text: text, mentions: named.map(\.mention), files: files.map(\.file), written: .now, receipt: Parcel.receipt(id, hash: paired.hash))
    weight = files.reduce(0) { $0 + $1.file.size }
    let urls = files.map(\.url)
    let written = await Task.detached { (try? Shelf.keep(kept, files: urls)) != nil }.value
    guard written else { return stage = .failed }

    guard let address = await address?.value else {
      // Refused, it is to be shared again once the phone is paired anew: this one would be from another phone then.
      if stage == .refused { Shelf.remove(kept.id) } else { stage = .kept(nil) }
      return
    }
    let sealed = await Task.detached {
      guard let place = Shelf.sealed(kept.id) else { return URL?.none }
      let inside = kept.files.indices.compactMap { Shelf.file(kept.id, $0) }
      return (try? Parcel.seal(kept, files: inside, hash: paired.hash, at: place)) == nil ? nil : place
    }.value
    guard let sealed, let url = URL(string: "\(address)/api/parcel?device=\(paired.tag)&id=\(kept.id)") else {
      Shelf.ended(kept.id, taken: false)
      return stage = .kept(nil)
    }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
    upload = Upload(kept.id, request, file: sealed) { [weak self] in self?.progress = $0 } done: { [weak self] taken, reason in self?.over(kept, taken: taken, reason: reason) }
  }

  private func over(_ kept: Kept, taken: Bool, reason: String?) {
    guard taken else { return stage = .kept(reason) }
    if let bot { Talked.to(bot.id, name: bot.name) }
    stage = .sent
  }

  private func free(_ name: String, _ taken: inout Set<String>) -> String {
    let base = (name as NSString).deletingPathExtension, end = (name as NSString).pathExtension
    var free = name
    var n = 2
    while !taken.insert(free.lowercased()).inserted {
      free = "\(base) \(n)" + (end.isEmpty ? "" : ".\(end)")
      n += 1
    }
    return free
  }

  /** Closes the sheet, once what was sent is iOS's to go on with. */
  func close() {
    Task {
      await handing?.value
      try? FileManager.default.removeItem(at: reader.folder)
      leave()
    }
  }
}

/** One message on its way, as iOS sends it: with this sheet or without. It is there until it is done, also once the sheet is closed. */
private final class Upload: NSObject, URLSessionDataDelegate {
  private let id: String
  private var heard = Data()
  private let progress: @MainActor (Double) -> Void
  private let done: @MainActor (Bool, String?) -> Void

  init(_ id: String, _ request: URLRequest, file: URL, progress: @escaping @MainActor (Double) -> Void, done: @escaping @MainActor (Bool, String?) -> Void) {
    self.id = id
    self.progress = progress
    self.done = done
    super.init()
    let session = URLSession(configuration: Sending.configuration(id), delegate: self, delegateQueue: .main)
    session.uploadTask(with: request, fromFile: file).resume()
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didSendBodyData sent: Int64, totalBytesSent: Int64, totalBytesExpectedToSend whole: Int64) {
    MainActor.assumeIsolated { progress(whole > 0 ? Double(totalBytesSent) / Double(whole) : 0) }
  }
  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) { heard.append(data) }
  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    let outcome = Sending.outcome(id, task.response, heard)
    Shelf.ended(id, taken: outcome.taken)
    session.finishTasksAndInvalidate()
    MainActor.assumeIsolated { done(outcome.taken, outcome.reason) }
  }
}
