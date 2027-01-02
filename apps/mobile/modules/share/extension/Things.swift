// What another app shares: a page, a piece of text, photos, videos and any other file. Each is read
// into what goes to the bot, and a small picture to show it by. Photos are made smaller, as the
// app's message box does (apps/mobile/src/Attachments.tsx): models see no more than that.
import AVFoundation
import ImageIO
import UIKit
import UniformTypeIdentifiers

/** The same limits as the message box's and the computer's: packages/client/src/attachments.ts, apps/server/src/attachments.ts. */
enum Limits {
  static let files = 10
  static let size = 100_000_000
  static let side = 2048
  /** Longer than this, a text goes as a file: a channel takes no more than 20,000 letters, and nobody reads that in a chat. */
  static let text = 10_000
}

struct Thing: Identifiable {
  enum What {
    /** Still being read. */
    case loading
    case link(URL, title: String?)
    case text(String)
    case file(URL, name: String, type: String, size: Int)
    /** It could not be read. */
    case failed
  }
  enum Look { case photo, video(seconds: Double?), other }

  let id = UUID()
  var what = What.loading
  var look = Look.other
  var picture: UIImage?

  var isFile: Bool {
    switch what {
    case .link, .text: false
    default: true
    }
  }
  var tooLarge: Bool { if case .file(_, _, _, let size) = what { size > Limits.size } else { false } }
}

struct Reader {
  /** Where the files read are put, until they are sent or the sheet goes. */
  let folder = FileManager.default.temporaryDirectory.appendingPathComponent("shared-\(UUID().uuidString)", isDirectory: true)

  init() { try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true) }

  /** Reads one of what was shared. `title` is what the app says with it: a page's title, in Safari. */
  func read(_ provider: NSItemProvider, title: String?) async -> Thing {
    func has(_ type: UTType) -> Bool { provider.hasItemConformingToTypeIdentifier(type.identifier) }
    if has(.gif) || has(.svg) { return await file(provider) }
    if has(.image) { return await photo(provider) }
    if has(.audiovisualContent) { return await file(provider) }
    if has(.url), !has(.fileURL), let url = await item(provider, .url) as? URL, !url.isFileURL {
      var thing = Thing(what: .link(url, title: title.flatMap { Self.plainTitle($0, of: url) }))
      thing.picture = await preview(provider)
      return thing
    }
    if has(.plainText) {
      switch await item(provider, .plainText) {
      case let text as String where !text.trimmed.isEmpty: return Self.said(text.trimmed)
      case let data as Data: if let text = String(data: data, encoding: .utf8)?.trimmed, !text.isEmpty { return Self.said(text) }
      // A text file.
      default: break
      }
    }
    return await file(provider)
  }

  /** Text that is nothing but an address is a link. */
  static func said(_ text: String) -> Thing {
    if !text.contains(where: \.isWhitespace), let url = URL(string: text), ["http", "https"].contains(url.scheme?.lowercased()), url.host != nil { return Thing(what: .link(url, title: nil)) }
    return Thing(what: .text(text))
  }

  /** What an app says with an address, when it is a title: one line, and not the address again. */
  private static func plainTitle(_ said: String, of url: URL) -> String? {
    let title = said.trimmed
    return title.isEmpty || title.count > 300 || title.contains("\n") || title == url.absoluteString ? nil : title
  }

  // ---- files

  private func photo(_ provider: NSItemProvider) async -> Thing {
    var read = await load(provider, .image)
    // A picture an app only has in memory comes as a file as well, and that one is no picture.
    if let file = read, !Self.isPicture(file) {
      try? FileManager.default.removeItem(at: file)
      read = await loadWithoutFile(provider, .image)
    }
    guard let from = read else { return Thing(what: .failed) }
    // A picture that is a file where it comes from has that name. Any other gets one from iOS that says nothing ("image.png").
    let called = provider.suggestedName ?? (provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) ? from.lastPathComponent : nil)
    let name = (called.map { ($0 as NSString).deletingPathExtension } ?? Self.photoName()) + ".jpg"
    let to = place(name)
    defer { try? FileManager.default.removeItem(at: from) }
    return await Task.detached {
      guard let source = CGImageSourceCreateWithURL(from as CFURL, nil), let image = Self.small(source, side: Limits.side), Self.write(image, to: to) else { return Thing(what: .failed) }
      return Thing(what: .file(to, name: name, type: "image/jpeg", size: Self.size(to)), look: .photo, picture: Self.small(source, side: 264).map(UIImage.init(cgImage:)))
    }.value
  }

  private func file(_ provider: NSItemProvider) async -> Thing {
    let types = provider.registeredTypeIdentifiers.compactMap(UTType.init)
    let type = types.first { $0.conforms(to: .data) && !$0.conforms(to: .url) } ?? .data
    guard let from = await load(provider, type) else { return Thing(what: .failed) }
    var folder: ObjCBool = false
    guard FileManager.default.fileExists(atPath: from.path, isDirectory: &folder), !folder.boolValue else { return Thing(what: .failed) }
    let name = from.lastPathComponent
    let real = UTType(filenameExtension: from.pathExtension) ?? type
    var thing = Thing(what: .file(from, name: name, type: real.preferredMIMEType ?? "application/octet-stream", size: Self.size(from)))
    if real.conforms(to: .audiovisualContent) {
      let film = AVURLAsset(url: from)
      let seconds = try? await film.load(.duration).seconds
      if real.conforms(to: .movie) {
        let frames = AVAssetImageGenerator(asset: film)
        frames.appliesPreferredTrackTransform = true
        frames.maximumSize = CGSize(width: 264, height: 264)
        thing.picture = (try? await frames.image(at: .zero).image).map(UIImage.init(cgImage:))
        thing.look = .video(seconds: seconds)
      }
    } else if real.conforms(to: .image), let source = CGImageSourceCreateWithURL(from as CFURL, nil), let small = Self.small(source, side: 264) {
      thing.picture = UIImage(cgImage: small)
      thing.look = .photo
    }
    return thing
  }

  private static func size(_ file: URL) -> Int { (try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0 }

  /** A place for a file of this name, each in a folder of its own: two can have the same one. */
  private func place(_ name: String) -> URL {
    let at = folder.appendingPathComponent(UUID().uuidString, isDirectory: true)
    try? FileManager.default.createDirectory(at: at, withIntermediateDirectories: true)
    return at.appendingPathComponent(name.replacingOccurrences(of: "/", with: "_"))
  }

  /** A copy of the file an app hands over, which is only there while it is handed over. */
  private func load(_ provider: NSItemProvider, _ type: UTType) async -> URL? {
    let copy: URL? = await withCheckedContinuation { done in
      provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { from, _ in
        guard let from else { return done.resume(returning: nil) }
        let to = place(from.lastPathComponent)
        done.resume(returning: (try? FileManager.default.copyItem(at: from, to: to)) == nil ? nil : to)
      }
    }
    if let copy { return copy }
    return await loadWithoutFile(provider, type)
  }

  /** Some apps hand over no file: a picture as it is in memory (a screenshot just taken), its bytes, or where it is. */
  private func loadWithoutFile(_ provider: NSItemProvider, _ type: UTType) async -> URL? {
    let name = (provider.suggestedName ?? Self.photoName()) + (type.preferredFilenameExtension.map { ".\($0)" } ?? "")
    switch await item(provider, type) {
    case let image as UIImage:
      let to = place(name)
      // A PNG does not say which way up it is.
      let data = image.imageOrientation == .up ? image.pngData() : image.jpegData(compressionQuality: 0.95)
      return (try? data?.write(to: to)) == nil ? nil : to
    case let data as Data:
      let to = place(name)
      return (try? data.write(to: to)) == nil ? nil : to
    case let from as URL where from.isFileURL:
      let to = place(from.lastPathComponent)
      let opened = from.startAccessingSecurityScopedResource()
      defer { if opened { from.stopAccessingSecurityScopedResource() } }
      return (try? FileManager.default.copyItem(at: from, to: to)) == nil ? nil : to
    default: return nil
    }
  }

  private func item(_ provider: NSItemProvider, _ type: UTType) async -> Any? {
    await withCheckedContinuation { done in
      provider.loadItem(forTypeIdentifier: type.identifier) { item, _ in done.resume(returning: item) }
    }
  }

  private func preview(_ provider: NSItemProvider) async -> UIImage? {
    await withCheckedContinuation { done in
      provider.loadPreviewImage(options: [NSItemProviderPreferredImageSizeKey: NSValue(cgSize: CGSize(width: 264, height: 264))]) { item, _ in done.resume(returning: item as? UIImage) }
    }
  }

  // ---- pictures

  private static func isPicture(_ file: URL) -> Bool { CGImageSourceCreateWithURL(file as CFURL, nil).map { CGImageSourceGetCount($0) > 0 } ?? false }

  /** A picture the right way up and no larger than `side` on its long side, read without ever having all of it in memory: a sheet like this one gets little. */
  private static func small(_ source: CGImageSource, side: Int) -> CGImage? {
    CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: side, kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
  }

  private static func write(_ image: CGImage, to file: URL) -> Bool {
    guard let out = CGImageDestinationCreateWithURL(file as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { return false }
    CGImageDestinationAddImage(out, flat(image), [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
    return CGImageDestinationFinalize(out)
  }

  /** What is see-through goes on white: a JPEG has no such thing, and it would come out black. */
  private static func flat(_ image: CGImage) -> CGImage {
    guard ![.none, .noneSkipFirst, .noneSkipLast].contains(image.alphaInfo) else { return image }
    let box = CGRect(x: 0, y: 0, width: image.width, height: image.height)
    guard let on = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return image }
    on.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
    on.fill(box)
    on.draw(image, in: box)
    return on.makeImage() ?? image
  }

  /** As the app names a photo that has no name of its own. */
  private static func photoName() -> String {
    let now = DateFormatter()
    now.locale = Locale(identifier: "en_US_POSIX")
    now.dateFormat = "'Photo' yyyy-MM-dd 'at' HH.mm.ss"
    return now.string(from: .now)
  }
}

extension String {
  var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
