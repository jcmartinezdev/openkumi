// What was shared, in the message box: photos as in the app's own (apps/mobile/src/Attachments.tsx),
// a page, a text or any other file on a wider tile with its name.
import SwiftUI

private let side: CGFloat = 60

struct Tray: View {
  @Bindable var share: Share

  var body: some View {
    let sending = share.stage == .sending
    Group {
      if share.tooMany && !sending {
        Choosing(share: share)
      } else {
        ScrollView(.horizontal) {
          HStack(spacing: 8) {
            ForEach(share.going) { thing in Tile(share: share, thing: thing, alone: share.going.count == 1) }
          }
          .padding(.horizontal, 12)
        }
        .scrollIndicators(.hidden)
      }
    }
    .padding(.top, 12)
    if sending && share.weight > 2_000_000 { Progress(share: share).padding(.horizontal, 14).padding(.top, 10) }
  }
}

/** How far a large one is. A small one is gone before it could be read. */
private struct Progress: View {
  let share: Share
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let look = Look(scheme)
    HStack(spacing: 10) {
      ProgressView(value: share.progress).tint(look.accent)
      Text(share.words("%@ of %@", mega(Double(share.weight) * share.progress), size(share.weight, share.words))).font(.caption).monospacedDigit().foregroundStyle(look.muted)
    }
    .accessibilityElement(children: .combine)
  }

  private func mega(_ bytes: Double) -> String { (bytes / 1_000_000).formatted(.number.precision(.fractionLength(0)).locale(share.words.locale)) }
}

private func size(_ bytes: Int, _ words: Words) -> String { Int64(bytes).formatted(.byteCount(style: .file).locale(words.locale)) }

/** More files than one message takes: which ten go. */
private struct Choosing: View {
  @Bindable var share: Share
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let look = Look(scheme)
    ScrollView {
      LazyVGrid(columns: [GridItem(.adaptive(minimum: 44), spacing: 5)], spacing: 5) {
        ForEach(share.files) { thing in
          let on = share.picked.contains(thing.id)
          Button { share.pick(thing.id) } label: {
            Color.clear.aspectRatio(1, contentMode: .fit)
              .overlay { Picture(thing: thing, look: look).opacity(on ? 1 : 0.35) }
              .clipShape(.rect(cornerRadius: 10))
              .overlay(alignment: .bottomTrailing) {
                Image(systemName: on ? "checkmark.circle.fill" : "circle").font(.system(size: 15, weight: .semibold)).symbolRenderingMode(.palette).foregroundStyle(.white, on ? look.accentFill : .white).padding(3).shadow(radius: 1)
              }
          }
          .buttonStyle(.plain)
          .accessibilityLabel(name(thing)).accessibilityAddTraits(on ? .isSelected : [])
        }
      }
      .padding(.horizontal, 12)
    }
    .frame(maxHeight: 156).fixedSize(horizontal: false, vertical: true)
  }

  private func name(_ thing: Thing) -> String { if case .file(_, let name, _, _) = thing.what { name } else { "" } }
}

/** A file's picture, filling its place, or a sign for its kind. */
private struct Picture: View {
  let thing: Thing
  let look: Look

  var body: some View {
    if let picture = thing.picture {
      Image(uiImage: picture).resizable().scaledToFill()
    } else {
      ZStack {
        look.bubble
        if case .loading = thing.what { ProgressView() } else { Image(systemName: symbol).font(.system(size: 23)).foregroundStyle(look.muted) }
      }
    }
  }

  private var symbol: String {
    switch thing.what {
    case .link: "globe"
    case .text: "text.alignleft"
    case .failed: "exclamationmark.triangle"
    case .file(_, _, let type, _): type.hasPrefix("audio/") ? "waveform" : type.hasPrefix("video/") ? "film" : type == "application/pdf" ? "doc.richtext" : "doc"
    case .loading: "doc"
    }
  }
}

private struct Tile: View {
  let share: Share
  let thing: Thing
  let alone: Bool
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let look = Look(scheme)
    HStack(spacing: 0) {
      Picture(thing: thing, look: look)
        .frame(width: side, height: side).clipped()
        .overlay(alignment: .bottomTrailing) {
          if case .video(let seconds?) = thing.look, seconds.isFinite {
            Text(Duration.seconds(seconds).formatted(.time(pattern: .minuteSecond))).font(.system(size: 10.5, weight: .semibold)).foregroundStyle(.white).padding(.horizontal, 4).padding(.vertical, 2).background(.black.opacity(0.62), in: .rect(cornerRadius: 5)).padding(4)
          }
        }
      if !bare {
        VStack(alignment: .leading, spacing: 1) {
          Text(title).font(.subheadline.weight(.medium)).lineLimit(2)
          if !under.isEmpty { Text(under).font(.caption).foregroundStyle(thing.tooLarge || failed ? look.bad : look.muted).lineLimit(1) }
        }
        // A file's name ends in what it is.
        .truncationMode(thing.isFile ? .middle : .tail)
        .padding(.leading, 10).padding(.trailing, 32)
        .frame(maxWidth: alone ? 270 : 180, alignment: .leading)
      }
    }
    .frame(height: side).background(look.bubble).clipShape(.rect(cornerRadius: 12))
    .overlay(RoundedRectangle(cornerRadius: 12).stroke(thing.tooLarge || failed ? look.bad : look.border))
    .accessibilityElement(children: .ignore).accessibilityLabel(bare || under.isEmpty ? title : "\(title), \(under)")
    .overlay(alignment: .topTrailing) {
      if share.stage != .sending && share.things.count > 1 {
        Button { share.remove(thing.id) } label: {
          Image(systemName: "xmark").font(.system(size: 8.5, weight: .heavy)).foregroundStyle(.white).frame(width: 18, height: 18).background(.black.opacity(0.6), in: .circle).padding(4).padding([.leading, .bottom], 10).contentShape(.rect)
        }
        .buttonStyle(.plain).accessibilityLabel(share.words("Remove %@", title))
      }
    }
  }

  private var failed: Bool { if case .failed = thing.what { true } else { false } }
  /** A photo needs no name. */
  private var bare: Bool {
    switch thing.what {
    case .loading: true
    case .file: if case .photo = thing.look { !thing.tooLarge && thing.picture != nil } else { false }
    default: false
    }
  }

  private var title: String {
    switch thing.what {
    case .loading: "…"
    case .link(let url, let title): title ?? url.host() ?? url.absoluteString
    case .text(let text): "“\(text.prefix(120))”"
    case .file(_, let name, _, _): name
    case .failed: share.words("This could not be read")
    }
  }

  private var under: String {
    let words = share.words
    switch thing.what {
    case .link(let url, let title): return title == nil ? (url.path().isEmpty || url.path() == "/" ? url.scheme ?? "" : url.path()) : url.host() ?? url.absoluteString
    case .text(let text):
      let count = text.split(whereSeparator: \.isWhitespace).count
      return count < 2 ? words("Text") : words("Text · %lld words", count)
    case .file(_, let name, _, let bytes):
      let size = size(bytes, words)
      if thing.tooLarge { return words("%@, too large", size) }
      let kind = (name as NSString).pathExtension.uppercased()
      return if case .video = thing.look { "\(words("Video")) · \(size)" } else { kind.isEmpty ? size : "\(kind) · \(size)" }
    case .loading: return ""
    case .failed: return share.things.count > 1 ? words("Take it out to send the rest.") : ""
    }
  }
}
