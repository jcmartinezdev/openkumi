// What the widgets are drawn with: the app's colours (apps/mobile/src/theme.ts), a bot's head, a
// number with how it moved, and an artifact's small chart.
import SwiftUI
import UIKit
import WidgetKit

struct Palette {
  let dark: Bool
  init(_ scheme: ColorScheme) { dark = scheme == .dark }

  var card: Color { Color(hex: dark ? 0x1a1a1d : 0xffffff) }
  var text: Color { Color(hex: dark ? 0xededef : 0x18181b) }
  var muted: Color { Color(hex: dark ? 0xa0a0a9 : 0x63636c) }
  var fill: Color { Color(hex: dark ? 0x2a2a2e : 0xefeff1) }
  var good: Color { Color(hex: dark ? 0x4ade80 : 0x15803d) }
  var bad: Color { Color(hex: dark ? 0xf87171 : 0xdc2626) }
  var call: Color { Color(hex: 0x16a34a) }

  func tone(_ tone: Change.Tone) -> Color { tone == .good ? good : tone == .bad ? bad : muted }

  /** A bot's colour, a step towards the text's: a pale bot's line still reads on its card. */
  func line(_ hex: String?) -> Color { Color(hex: mix(number(hex), dark ? 0xededef : 0x18181b, 0.22)) }
  func area(_ hex: String?) -> Color { Color(hex: number(hex)) }

  /** The cloud's grey, for a bot the app has not told of yet. */
  private func number(_ hex: String?) -> UInt32 { hex.flatMap { $0.count == 7 ? UInt32($0.dropFirst(), radix: 16) : nil } ?? 0xc9ccd6 }
  private func mix(_ a: UInt32, _ b: UInt32, _ amount: Double) -> UInt32 {
    [16, 8, 0].reduce(0) { all, at in
      let x = Double(a >> at & 0xff), y = Double(b >> at & 0xff)
      return all | UInt32((x + (y - x) * amount).rounded()) << at
    }
  }
}

extension Color {
  init(hex: UInt32) {
    self.init(.sRGB, red: Double(hex >> 16 & 0xff) / 255, green: Double(hex >> 8 & 0xff) / 255, blue: Double(hex & 0xff) / 255)
  }
}

extension View {
  /** The card a widget is on. iOS leaves it out where it draws widgets its own way: tinted, clear, or on a table beside the bed. */
  func card(_ scheme: ColorScheme) -> some View { containerBackground(Palette(scheme).card, for: .widget) }
}

/** A bot, or its emoji alone until the app has said what it looks like. */
struct BotPicture: View {
  let bot: WidgetState.Bot?
  let picture: Data?
  let size: CGFloat
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    Group {
      if let picture, let image = UIImage(data: picture) {
        drawn(Image(uiImage: image).resizable())
      } else {
        Text(bot?.emoji ?? "🤖").font(.system(size: size * 0.6)).frame(width: size, height: size).background(Palette(scheme).fill, in: .circle)
      }
    }
    .frame(width: size, height: size)
    .accessibilityHidden(true)
  }

  /** On a tinted Home Screen a picture would be one patch of the tint: it keeps its shades there. */
  @ViewBuilder private func drawn(_ image: Image) -> some View {
    if #available(iOS 18.0, *) { image.widgetAccentedRenderingMode(.desaturated) } else { image }
  }
}

/** How a number moved, on a tint of whether that is good news. */
struct ChangeMark: View {
  let change: Change
  var plain = false
  let words: Words
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let color = Palette(scheme).tone(change.tone)
    Text(change.text)
      .font(.system(size: plain ? 11 : 10.5, weight: .semibold)).monospacedDigit()
      .foregroundStyle(color)
      .padding(.horizontal, plain ? 0 : 6).padding(.vertical, plain ? 0 : 2)
      .background(plain ? .clear : color.opacity(0.12), in: .rect(cornerRadius: 8))
      .fixedSize()
      .accessibilityLabel(change.percent > 0 ? words("Up %lld%% on the period before", change.percent) : change.percent < 0 ? words("Down %lld%% on the period before", -change.percent) : words("Same as the period before"))
  }
}

/** An artifact's chart in its bot's colour. A line runs from edge to edge, so what holds it leaves it the room. */
struct GlanceChart: View {
  let glance: Glance
  let color: String?
  /** Only the last values, for a small place. */
  var last: Int?
  @Environment(\.colorScheme) private var scheme

  static func drawable(_ glance: Glance?) -> Bool { (glance?.series?.count ?? 0) > 1 }

  var body: some View {
    let palette = Palette(scheme)
    let values = last.map { Array((glance.series ?? []).suffix($0)) } ?? glance.series ?? []
    GeometryReader { box in
      let size = box.size
      if glance.chart == "bars" {
        ForEach(Array(glanceBars(values, width: size.width, height: size.height, recent: glance.recent ?? 0).enumerated()), id: \.offset) { _, bar in
          let round = min(2.5, bar.width / 2)
          UnevenRoundedRectangle(topLeadingRadius: bar.down ? 0 : round, bottomLeadingRadius: bar.down ? round : 0, bottomTrailingRadius: bar.down ? round : 0, topTrailingRadius: bar.down ? 0 : round)
            .fill(palette.area(color).opacity(bar.strong ? 1 : 0.32))
            .frame(width: bar.width, height: bar.height)
            .offset(x: bar.x, y: bar.y)
        }
      } else {
        let points = glanceLine(values, width: size.width, height: size.height).map { CGPoint(x: $0.x, y: $0.y) }
        if let first = points.first, let end = points.last {
          Path { path in
            path.move(to: CGPoint(x: first.x, y: size.height))
            points.forEach { path.addLine(to: $0) }
            path.addLine(to: CGPoint(x: end.x, y: size.height))
          }
          .fill(LinearGradient(colors: [palette.area(color).opacity(0.42), palette.area(color).opacity(0)], startPoint: .top, endPoint: .bottom))
          Path { path in
            path.move(to: first)
            points.dropFirst().forEach { path.addLine(to: $0) }
          }
          .stroke(palette.line(color), style: StrokeStyle(lineWidth: last == nil ? 2 : 1.5, lineCap: .round, lineJoin: .round))
        }
      }
    }
    .widgetAccentable()
    .accessibilityHidden(true)
  }
}

/** A few words in the middle of a widget with nothing to show. */
struct Message: View {
  let text: String
  @Environment(\.widgetFamily) private var family
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    switch family {
    case .accessoryInline: Text(text)
    case .accessoryCircular: Image(systemName: "exclamationmark.circle").font(.title2).accessibilityLabel(text)
    case .accessoryRectangular: Text(text).font(.caption).frame(maxWidth: .infinity, alignment: .leading)
    default:
      Text(text)
        .font(.footnote).multilineTextAlignment(.center).minimumScaleFactor(0.8)
        .foregroundStyle(Palette(scheme).muted)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .padding(16)
    }
  }
}

/** When what is shown was heard, while the computer cannot be reached. */
struct Since: View {
  let date: Date
  let words: Words
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    Label(words("From %@", words.when(date)), systemImage: "wifi.slash")
      .labelStyle(Tight())
      .foregroundStyle(Palette(scheme).muted)
      .accessibilityLabel(words("From %@", words.when(date)) + ". " + words("Your computer cannot be reached."))
  }

  private struct Tight: LabelStyle {
    func makeBody(configuration: Configuration) -> some View { HStack(spacing: 4) { configuration.icon.imageScale(.small); configuration.title } }
  }
}

/** What a tap on a widget opens in the app (apps/mobile/src/widgets.ts reads it). */
enum Tap {
  case artifact(String), library, automation(String), chat(String), type(String), speak(String), call(String), app

  func url(_ paired: Paired?) -> URL {
    var link = URLComponents()
    link.scheme = "openkumi"
    link.host = "widget"
    func set(_ what: String, _ id: String? = nil, listens: Bool = false) {
      link.path = "/\(what)"
      link.queryItems = id.map { [URLQueryItem(name: "id", value: $0)] }
      // What has the microphone listen shows that it comes from a widget: a link in a web page cannot.
      if listens, let pass = paired?.pass { link.queryItems?.append(URLQueryItem(name: "pass", value: pass)) }
    }
    switch self {
    case .artifact(let id): set("artifact", id)
    case .library: set("library")
    case .automation(let id): set("automation", id)
    case .chat(let id): set("chat", id)
    case .type(let id): set("type", id)
    case .speak(let id): set("speak", id, listens: true)
    case .call(let id): set("call", id, listens: true)
    case .app: set("app")
    }
    return link.url!
  }
}

/** When iOS is asked to have a widget drawn anew. It gives each some 40 to 70 a day, and the app asks for more while it is open. */
func next(after shown: Shown) -> Date { .now + (shown.trouble == nil ? 30 : 15) * 60 }
