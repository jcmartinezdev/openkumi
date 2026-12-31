// An artifact's number: on the Home Screen with its chart, and on the Lock Screen.
import AppIntents
import SwiftUI
import WidgetKit

struct PickArtifact: WidgetConfigurationIntent {
  static let title: LocalizedStringResource = "Artifact"
  static let description = IntentDescription("The number one of your live artifacts leads with.")

  @Parameter(title: "Artifact") var artifact: ArtifactChoice?
  @Parameter(title: "Bot’s face", default: true) var face: Bool
}

struct ArtifactEntry: TimelineEntry {
  var date = Date.now
  var shown: Shown
  var artifact: WidgetState.Artifact?
  var bot: WidgetState.Bot?
  var drawn: Drawn?
  var face = true

  var url: URL { (artifact.map { Tap.artifact($0.id) } ?? .app).url(shown.paired) }

  init(_ shown: Shown, _ setup: PickArtifact) {
    self.shown = shown
    // One that was picked and is gone is not made up for with another.
    artifact = setup.artifact.map { picked in shown.state?.artifacts.first { $0.id == picked.id } } ?? ranked(shown.state).first
    bot = artifact.flatMap { shown.state?.bot($0.botId) }
    face = setup.face
    drawn = bot.flatMap { Handed.readBot($0.id) }
  }

  /** In the list of widgets to add, before there is anything of one's own to show. */
  static var sample: ArtifactEntry {
    let words = Words()
    let glance = Glance(label: words("Visits this week"), value: 1284, previous: 1146, series: [140, 162, 151, 178, 170, 196, 188, 204, 199, 231, 224, 262], chart: "line", better: "up")
    let page = WidgetState.Artifact(id: "sample", botId: "sample", title: words("My website"), every: 1440, refreshed: Date.now.timeIntervalSince1970 * 1000, glance: glance)
    var entry = ArtifactEntry(Shown(state: WidgetState(main: "sample", bots: [.init(id: "sample", name: "Kumi", emoji: "📈")], artifacts: [page], automations: []), at: .now), PickArtifact())
    entry.drawn = Drawn(color: "#8b7cf6")
    return entry
  }
}

struct ArtifactProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> ArtifactEntry { .sample }

  func snapshot(for setup: PickArtifact, in context: Context) async -> ArtifactEntry {
    let entry = ArtifactEntry(context.isPreview ? await Latest.shared.kept() : await Latest.shared.shown(), setup)
    return context.isPreview && entry.artifact?.glance == nil ? .sample : entry
  }

  func timeline(for setup: PickArtifact, in context: Context) async -> Timeline<ArtifactEntry> {
    let shown = await Latest.shared.shown()
    return Timeline(entries: [ArtifactEntry(shown, setup)], policy: .after(next(after: shown)))
  }
}

struct ArtifactWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "artifact", intent: PickArtifact.self, provider: ArtifactProvider()) { ArtifactView(entry: $0) }
      .configurationDisplayName("Artifact")
      .description("The number one of your live artifacts leads with.")
      .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
      .contentMarginsDisabled()
  }
}

struct ArtifactView: View {
  let entry: ArtifactEntry
  @Environment(\.widgetFamily) private var family
  @Environment(\.colorScheme) private var scheme

  private var words: Words { entry.shown.words }
  private var palette: Palette { Palette(scheme) }

  var body: some View {
    Group {
      if let page = entry.artifact {
        switch family {
        case .accessoryInline: inline(page)
        case .accessoryCircular: circular(page)
        case .accessoryRectangular: rectangular(page)
        case .systemMedium: medium(page)
        default: small(page)
        }
      } else {
        Message(text: missing)
      }
    }
    .widgetURL(entry.url)
    .card(scheme)
  }

  private var missing: String {
    if entry.shown.state == nil { return words.trouble(entry.shown.trouble ?? .unreachable) }
    return entry.shown.state!.artifacts.isEmpty ? words("No live artifacts yet. Ask a bot to make one.") : words("This artifact is no longer there. Hold the widget to pick another.")
  }

  // ---- the Home Screen

  private func small(_ page: WidgetState.Artifact) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      VStack(alignment: .leading, spacing: 0) {
        HStack(alignment: .top, spacing: 6) {
          Text(page.title).font(.system(size: 13, weight: .semibold)).foregroundStyle(palette.text)
            .lineLimit(page.glance == nil ? 4 : entry.face ? 2 : 1).frame(maxWidth: .infinity, minHeight: entry.face ? 32 : 0, alignment: .topLeading)
          if entry.face { BotPicture(bot: entry.bot, picture: entry.drawn?.head, size: 32) }
        }
        if let glance = page.glance {
          HStack(spacing: 6) {
            number(glance, 29).layoutPriority(1)
            if let change = glanceChange(glance) { ChangeMark(change: change, words: words) }
          }
          .padding(.top, 4)
          foot(page, glance.label).padding(.top, 1)
        } else {
          Spacer(minLength: 4)
          foot(page, words("Refreshed %@", words.when(Date(milliseconds: page.refreshed))))
        }
      }
      .padding(.horizontal, 14).padding(.top, 14).padding(.bottom, page.glance == nil ? 14 : 0)
      // Ahead of the chart, which takes what is left: the number would shrink to a share of the height.
      .layoutPriority(1)
      if let glance = page.glance {
        Spacer(minLength: 6)
        if GlanceChart.drawable(glance) {
          let bars = glance.chart == "bars"
          GlanceChart(glance: glance, color: entry.drawn?.color).padding(.horizontal, bars ? 14 : 0).padding(.bottom, bars ? 14 : 0).frame(maxHeight: 56)
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .accessibilityElement(children: .combine)
  }

  private func medium(_ page: WidgetState.Artifact) -> some View {
    HStack(alignment: .bottom, spacing: 12) {
      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 9) {
          if entry.face { BotPicture(bot: entry.bot, picture: entry.drawn?.head, size: 36) }
          VStack(alignment: .leading, spacing: 0) {
            Text(page.title).font(.system(size: 14, weight: .semibold)).foregroundStyle(palette.text).lineLimit(1)
            Text(entry.bot?.name ?? "").font(.system(size: 11.5)).foregroundStyle(palette.muted).lineLimit(1)
          }
        }
        Spacer(minLength: 6)
        if let glance = page.glance {
          HStack(spacing: 8) {
            number(glance, 33).layoutPriority(1)
            if let change = glanceChange(glance) { ChangeMark(change: change, words: words) }
          }
          Text(glance.label).font(.system(size: 12)).foregroundStyle(palette.muted).lineLimit(1).padding(.top, 1)
        }
        foot(page, "\(page.failed == true ? words("Refresh failed") : words.frequency(page.every)) · \(words.when(Date(milliseconds: page.refreshed)))").padding(.top, 3)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      if let glance = page.glance, GlanceChart.drawable(glance) { GlanceChart(glance: glance, color: entry.drawn?.color).frame(width: 140, height: 74) }
    }
    .padding(16)
    .accessibilityElement(children: .combine)
  }

  private func number(_ glance: Glance, _ size: CGFloat) -> some View {
    Text(glanceNumber(glance, locale: words.locale))
      .font(.system(size: size, weight: .bold)).monospacedDigit().kerning(-size * 0.03)
      .foregroundStyle(palette.text)
      .lineLimit(1).minimumScaleFactor(0.5)
      .privacySensitive()
      .widgetAccentable()
  }

  /** The line under the number, or since when it stands while the computer cannot be reached. */
  @ViewBuilder private func foot(_ page: WidgetState.Artifact, _ text: String) -> some View {
    Group {
      if let since = entry.shown.since { Since(date: since, words: words) } else { Text(text).foregroundStyle(palette.muted) }
    }
    .font(.system(size: 11.5)).lineLimit(1)
  }

  // ---- the Lock Screen: one colour, the phone's own

  private func inline(_ page: WidgetState.Artifact) -> some View {
    let number = page.glance.map { glanceNumber($0, locale: words.locale) }
    // Since when it stands goes ahead of what it is, which would push it off the line.
    let parts = entry.shown.since.map { [number ?? page.title, words("From %@", words.short($0))] }
      ?? [number.map { "\($0) " + (page.glance?.label ?? "") } ?? page.title, page.glance.flatMap(glanceChange)?.text]
    return Text(parts.compactMap { $0 }.joined(separator: " · ")).privacySensitive()
  }

  @ViewBuilder private func circular(_ page: WidgetState.Artifact) -> some View {
    if let glance = page.glance {
      let text = Text(glanceNumber(glance, locale: words.locale, tight: true)).monospacedDigit()
      Group {
        if glance.suffix == "%", (0...100).contains(glance.value), entry.shown.since == nil {
          Gauge(value: glance.value, in: 0...100) { EmptyView() } currentValueLabel: { text }.gaugeStyle(.accessoryCircularCapacity)
        } else {
          ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
              text.font(.system(size: 18, weight: .bold)).lineLimit(1).minimumScaleFactor(0.5)
              if let note = entry.shown.since.map(words.short) ?? glanceChange(glance)?.text { Text(note).font(.system(size: 10, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7) }
            }
            .padding(6)
          }
        }
      }
      .privacySensitive()
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(["\(page.title), \(glanceNumber(glance, locale: words.locale)) \(glance.label)", entry.shown.since.map { words("From %@", words.when($0)) }].compactMap { $0 }.joined(separator: ". "))
    } else {
      Message(text: page.title)
    }
  }

  private func rectangular(_ page: WidgetState.Artifact) -> some View {
    VStack(alignment: .leading, spacing: 1) {
      Text(page.title).font(.headline).lineLimit(1).widgetAccentable()
      if let glance = page.glance {
        Text([glanceNumber(glance, locale: words.locale), glanceChange(glance)?.text].compactMap { $0 }.joined(separator: "  ")).monospacedDigit().lineLimit(1).privacySensitive()
      }
      if let since = entry.shown.since {
        Since(date: since, words: words).lineLimit(1)
      } else {
        Text(page.glance?.label ?? words("Refreshed %@", words.when(Date(milliseconds: page.refreshed)))).foregroundStyle(.secondary).lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
  }
}
