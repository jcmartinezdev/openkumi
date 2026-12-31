// Several artifacts at once: the three with a number that were changed last, a row each.
import SwiftUI
import WidgetKit

struct LibraryEntry: TimelineEntry {
  struct Row: Identifiable {
    var artifact: WidgetState.Artifact
    var bot: WidgetState.Bot?
    var drawn: Drawn?
    var id: String { artifact.id }
  }

  var date = Date.now
  var shown: Shown
  var rows: [Row]

  init(_ shown: Shown) {
    self.shown = shown
    rows = ranked(shown.state).prefix(3).map { page in
      let bot = shown.state?.bot(page.botId)
      return Row(artifact: page, bot: bot, drawn: bot.flatMap { Handed.readBot($0.id) })
    }
  }

  static var sample: LibraryEntry {
    let words = Words()
    let first = ArtifactEntry.sample
    func page(_ id: String, _ title: String, _ glance: Glance) -> WidgetState.Artifact { .init(id: id, botId: "sample", title: title, every: 1440, refreshed: 0, glance: glance) }
    var entry = LibraryEntry(Shown(state: WidgetState(main: "sample", bots: first.shown.state!.bots, artifacts: [
      first.artifact!,
      page("spending", words("Spending"), Glance(label: words("This month"), value: 412, previous: 455, series: [18, 40, 22, 35, 12, 48, 30, 26, 41, 20], chart: "bars", better: "down", prefix: "$")),
      page("habits", words("Habits"), Glance(label: words("Done today"), value: 80, previous: 70, series: [40, 55, 50, 62, 60, 71, 70, 80], chart: "line", better: "up", suffix: "%")),
    ], automations: []), at: .now))
    entry.rows.indices.forEach { entry.rows[$0].drawn = Drawn(color: ["#8b7cf6", "#f59e6b", "#5bbf95"][$0]) }
    return entry
  }
}

struct LibraryProvider: TimelineProvider {
  func placeholder(in context: Context) -> LibraryEntry { .sample }

  func getSnapshot(in context: Context, completion: @escaping (LibraryEntry) -> Void) {
    let preview = context.isPreview
    Task {
      let entry = LibraryEntry(preview ? await Latest.shared.kept() : await Latest.shared.shown())
      completion(preview && entry.rows.isEmpty ? .sample : entry)
    }
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<LibraryEntry>) -> Void) {
    Task {
      let shown = await Latest.shared.shown()
      completion(Timeline(entries: [LibraryEntry(shown)], policy: .after(next(after: shown))))
    }
  }
}

struct LibraryWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "library", provider: LibraryProvider()) { LibraryView(entry: $0) }
      .configurationDisplayName("Artifacts")
      .description("The numbers of the artifacts you changed last.")
      .supportedFamilies([.systemMedium])
      .contentMarginsDisabled()
  }
}

struct LibraryView: View {
  let entry: LibraryEntry
  @Environment(\.colorScheme) private var scheme

  private var words: Words { entry.shown.words }

  var body: some View {
    Group {
      if entry.rows.isEmpty {
        Message(text: entry.shown.state == nil ? words.trouble(entry.shown.trouble ?? .unreachable) : words("No live artifacts yet. Ask a bot to make one."))
      } else {
        VStack(spacing: 0) {
          ForEach(entry.rows) { row in
            Link(destination: Tap.artifact(row.artifact.id).url(entry.shown.paired)) { line(row) }.frame(maxHeight: 46)
          }
          if let since = entry.shown.since { Since(date: since, words: words).font(.system(size: 11)).frame(maxWidth: .infinity, alignment: .leading) }
        }
        .frame(maxHeight: .infinity, alignment: entry.rows.count < 3 ? .top : .center)
        .padding(.horizontal, 16).padding(.vertical, 9)
      }
    }
    .widgetURL((entry.rows.isEmpty ? Tap.app : .library).url(entry.shown.paired))
    .card(scheme)
  }

  private func line(_ row: LibraryEntry.Row) -> some View {
    let palette = Palette(scheme)
    let page = row.artifact
    return HStack(spacing: 10) {
      BotPicture(bot: row.bot, picture: row.drawn?.head, size: 32)
      VStack(alignment: .leading, spacing: 0) {
        Text(page.title).font(.system(size: 13, weight: .semibold)).foregroundStyle(palette.text)
        Text(page.glance?.label ?? row.bot?.name ?? "").font(.system(size: 11.5)).foregroundStyle(palette.muted)
      }
      .lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
      if let glance = page.glance {
        if GlanceChart.drawable(glance) { GlanceChart(glance: glance, color: row.drawn?.color, last: 14).frame(width: 56, height: 24) }
        VStack(alignment: .trailing, spacing: 0) {
          Text(glanceNumber(glance, locale: words.locale)).font(.system(size: 15, weight: .bold)).monospacedDigit().foregroundStyle(palette.text).lineLimit(1).minimumScaleFactor(0.6).privacySensitive()
          if let change = glanceChange(glance) { ChangeMark(change: change, plain: true, words: words) }
        }
        .frame(width: 62, alignment: .trailing)
      }
    }
    .frame(maxHeight: .infinity)
    .contentShape(.rect)
    .accessibilityElement(children: .combine)
  }
}
