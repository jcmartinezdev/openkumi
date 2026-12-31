// The shortcuts: write or say something to a bot, call one, and run an automation.
import AppIntents
import SwiftUI
import WidgetKit

struct BotEntry: TimelineEntry {
  struct Who: Identifiable {
    var bot: WidgetState.Bot
    var drawn: Drawn?
    var id: String { bot.id }
  }

  var date = Date.now
  var shown: Shown
  /** The one to ask or to call: the main assistant, or the one picked. */
  var who: Who?
  /** The ones under it, when there is room for them. */
  var others: [Who] = []

  var words: Words { shown.words }

  static func with(_ bot: WidgetState.Bot?) -> Who? { bot.map { Who(bot: $0, drawn: Handed.readBot($0.id)) } }

  static var sample: BotEntry {
    let bots = [("kumi", "Kumi", "🐻"), ("scout", "Scout", "🔎"), ("chef", "Chef", "🍳"), ("coach", "Coach", "🏃")].map { WidgetState.Bot(id: $0.0, name: $0.1, emoji: $0.2) }
    let state = WidgetState(main: "kumi", bots: bots, artifacts: [], automations: [])
    return BotEntry(shown: Shown(state: state, at: .now), who: Who(bot: bots[0]), others: bots.map { Who(bot: $0) })
  }
}

// ---- asking

struct PickBots: WidgetConfigurationIntent {
  static let title: LocalizedStringResource = "Ask a bot"
  static let description = IntentDescription("Write or say something to a bot, or open another.")

  /** None picked: the main assistant. */
  @Parameter(title: "Bot to ask") var ask: BotChoice?
  /** The ones under it. None picked: the first ones in the owner's order. */
  @Parameter(title: "Bots below") var bots: [BotChoice]?
}

struct AskProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> BotEntry { .sample }

  private func entry(_ shown: Shown, _ setup: PickBots) -> BotEntry {
    guard let state = shown.state else { return BotEntry(shown: shown) }
    let picked = (setup.bots ?? []).compactMap { state.bot($0.id) }
    let bots = picked.isEmpty ? state.bots.filter { $0.hidden != true } : picked
    // The same one picked twice is one.
    var seen = Set<String>()
    // The widget names who it asks, so for one that is gone the main assistant can stand in.
    let who = setup.ask.flatMap { state.bot($0.id) } ?? state.bot(state.main)
    return BotEntry(shown: shown, who: BotEntry.with(who), others: bots.filter { seen.insert($0.id).inserted }.prefix(4).compactMap(BotEntry.with))
  }

  func snapshot(for setup: PickBots, in context: Context) async -> BotEntry {
    let entry = entry(context.isPreview ? await Latest.shared.kept() : await Latest.shared.shown(), setup)
    return context.isPreview && entry.who == nil ? .sample : entry
  }

  func timeline(for setup: PickBots, in context: Context) async -> Timeline<BotEntry> {
    let shown = await Latest.shared.shown()
    return Timeline(entries: [entry(shown, setup)], policy: .after(rarely(after: shown)))
  }
}

/** Bots change far less than numbers do, and the app says when they have. */
private func rarely(after shown: Shown) -> Date { .now + (shown.trouble == nil ? 6 * 3600 : 15 * 60) }

struct AskWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "ask", intent: PickBots.self, provider: AskProvider()) { AskView(entry: $0) }
      .configurationDisplayName("Ask a bot")
      .description("Write or say something to a bot, or open another.")
      .supportedFamilies([.systemMedium])
      .contentMarginsDisabled()
  }
}

struct AskView: View {
  let entry: BotEntry
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette(scheme), words = entry.words, paired = entry.shown.paired
    Group {
      if let who = entry.who {
        VStack(spacing: 14) {
          HStack(spacing: 8) {
            Link(destination: Tap.type(who.id).url(paired)) {
              Text(words("Ask %@…", who.bot.name))
                .font(.system(size: 16)).foregroundStyle(palette.muted).lineLimit(1)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                .padding(.leading, 18)
                .background(palette.fill, in: .capsule)
            }
            Link(destination: Tap.speak(who.id).url(paired)) {
              Image(systemName: "mic.fill").font(.system(size: 17, weight: .semibold)).foregroundStyle(palette.card)
                .frame(width: 46).frame(maxHeight: .infinity)
                .background(palette.text, in: .circle)
            }
            .accessibilityLabel(words("Say something to %@", who.bot.name))
          }
          .frame(height: 46)
          HStack(alignment: .top, spacing: 0) {
            ForEach(entry.others) { other in
              Link(destination: Tap.chat(other.id).url(paired)) {
                VStack(spacing: 4) {
                  BotPicture(bot: other.bot, picture: other.drawn?.head, size: 44)
                  Text(other.bot.name).font(.system(size: 11.5, weight: .medium)).foregroundStyle(palette.text).lineLimit(1)
                }
                .frame(maxWidth: .infinity)
                .contentShape(.rect)
              }
            }
          }
        }
        .padding(.horizontal, 16).frame(maxHeight: .infinity)
      } else {
        Message(text: words.trouble(entry.shown.trouble ?? .unreachable))
      }
    }
    .widgetURL((entry.who.map { .type($0.id) } ?? Tap.app).url(paired))
    .card(scheme)
  }
}

// ---- calling

struct PickBot: WidgetConfigurationIntent {
  static let title: LocalizedStringResource = "Call a bot"
  static let description = IntentDescription("Calls one of your bots.")

  /** None picked: the main assistant. */
  @Parameter(title: "Bot") var bot: BotChoice?
}

struct CallProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> BotEntry { .sample }

  private func entry(_ shown: Shown, _ setup: PickBot) -> BotEntry {
    BotEntry(shown: shown, who: BotEntry.with(shown.state.flatMap { state in state.bot(setup.bot?.id ?? state.main) }))
  }

  func snapshot(for setup: PickBot, in context: Context) async -> BotEntry {
    let entry = entry(context.isPreview ? await Latest.shared.kept() : await Latest.shared.shown(), setup)
    return context.isPreview && entry.who == nil ? .sample : entry
  }

  func timeline(for setup: PickBot, in context: Context) async -> Timeline<BotEntry> {
    let shown = await Latest.shared.shown()
    return Timeline(entries: [entry(shown, setup)], policy: .after(rarely(after: shown)))
  }
}

struct CallWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "call", intent: PickBot.self, provider: CallProvider()) { CallView(entry: $0) }
      .configurationDisplayName("Call a bot")
      .description("Calls one of your bots.")
      .supportedFamilies([.systemSmall, .accessoryCircular])
      .contentMarginsDisabled()
  }
}

struct CallView: View {
  let entry: BotEntry
  @Environment(\.widgetFamily) private var family
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let words = entry.words
    Group {
      if let who = entry.who {
        if family == .accessoryCircular {
          ZStack {
            AccessoryWidgetBackground()
            Image(systemName: "phone.fill").font(.system(size: 24)).widgetAccentable()
          }
          .accessibilityLabel(words("Call %@", who.bot.name))
        } else {
          VStack(spacing: 6) {
            BotPicture(bot: who.bot, picture: who.drawn?.whole, size: 88)
            Label(words("Call %@", who.bot.name), systemImage: "phone.fill")
              .font(.system(size: 13, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
              .foregroundStyle(.white)
              .padding(.horizontal, 10)
              .frame(maxWidth: .infinity).frame(height: 34)
              .background(Palette(scheme).call, in: .capsule)
          }
          .padding(14).frame(maxHeight: .infinity)
        }
      } else {
        Message(text: entry.shown.state == nil ? words.trouble(entry.shown.trouble ?? .unreachable) : words("This bot is no longer there. Hold the widget to pick another."))
      }
    }
    .widgetURL((entry.who.map { .call($0.id) } ?? Tap.app).url(entry.shown.paired))
    .card(scheme)
  }
}

// ---- running an automation

struct PickAutomation: WidgetConfigurationIntent {
  static let title: LocalizedStringResource = "Run an automation"
  static let description = IntentDescription("Runs an automation in one tap, without opening the app.")

  @Parameter(title: "Automation") var automation: AutomationChoice?
}

/** The widget's button. iOS runs it here, with the app closed, and has the widget drawn anew after it. */
struct RunNow: AppIntent {
  static let title: LocalizedStringResource = "Run an automation"
  static let isDiscoverable = false
  // Beside the bed or on a locked phone, only for who can unlock it.
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

  @Parameter(title: "Automation") var automation: String

  init() {}
  init(_ automation: String) { self.automation = automation }

  func perform() async throws -> some IntentResult {
    do {
      try await Latest.shared.run(automation)
      Refused.clear(automation)
    } catch {
      Refused.note(automation, Words(Handed.readPaired()).trouble(error as? Trouble ?? .unreachable))
    }
    return .result()
  }
}

/** Why the last tap on Run now ran nothing, which the widget says for a minute. */
enum Refused {
  private static let lasts: TimeInterval = 60
  private static func key(_ automation: String) -> String { "refused:\(automation)" }

  static func note(_ automation: String, _ why: String) { UserDefaults.standard.set(["why": why, "at": Date.now.timeIntervalSince1970] as [String: Any], forKey: key(automation)) }
  static func clear(_ automation: String) { UserDefaults.standard.removeObject(forKey: key(automation)) }
  static func current(_ automation: String) -> (why: String, until: Date)? {
    guard let noted = UserDefaults.standard.dictionary(forKey: key(automation)), let why = noted["why"] as? String, let at = noted["at"] as? Double else { return nil }
    let until = Date(timeIntervalSince1970: at + lasts)
    return until > .now ? (why, until) : nil
  }
}

struct RunEntry: TimelineEntry {
  var date = Date.now
  var shown: Shown
  var automation: WidgetState.Automation?
  /** Nothing was picked yet, rather than what was picked being gone. */
  var unset = false
  var who: BotEntry.Who?
  var refused: String?

  static var sample: RunEntry {
    let words = Words()
    let bot = WidgetState.Bot(id: "sample", name: "Scout", emoji: "🔎")
    let automation = WidgetState.Automation(id: "sample", botId: "sample", title: words("Morning news"), lastRunAt: Calendar.current.startOfDay(for: .now).addingTimeInterval(7 * 3600).timeIntervalSince1970 * 1000, lastStatus: "completed")
    return RunEntry(shown: Shown(state: WidgetState(main: "sample", bots: [bot], artifacts: [], automations: [automation]), at: .now), automation: automation, who: .init(bot: bot))
  }
}

struct RunProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> RunEntry { .sample }

  private func entry(_ shown: Shown, _ setup: PickAutomation) -> RunEntry {
    let automation = setup.automation.flatMap { picked in shown.state?.automations.first { $0.id == picked.id } }
    return RunEntry(shown: shown, automation: automation, unset: setup.automation == nil, who: BotEntry.with(automation.flatMap { shown.state?.bot($0.botId) }))
  }

  func snapshot(for setup: PickAutomation, in context: Context) async -> RunEntry {
    if context.isPreview && setup.automation == nil { return .sample }
    return entry(await Latest.shared.shown(), setup)
  }

  func timeline(for setup: PickAutomation, in context: Context) async -> Timeline<RunEntry> {
    let shown = await Latest.shared.shown()
    let now = entry(shown, setup)
    // A run takes minutes: looked at again soon, to say how it went.
    let again = now.automation?.lastStatus == "running" ? Date.now + 3 * 60 : next(after: shown)
    guard let automation = now.automation, let (why, until) = Refused.current(automation.id) else { return Timeline(entries: [now], policy: .after(again)) }
    var said = now, after = now
    said.refused = why
    after.date = until
    return Timeline(entries: [said, after], policy: .after(again))
  }
}

struct RunWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "run", intent: PickAutomation.self, provider: RunProvider()) { RunView(entry: $0) }
      .configurationDisplayName("Run an automation")
      .description("Runs an automation in one tap, without opening the app.")
      .supportedFamilies([.systemSmall])
      .contentMarginsDisabled()
  }
}

struct RunView: View {
  let entry: RunEntry
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette(scheme), words = entry.shown.words
    Group {
      if let automation = entry.automation {
        let running = automation.lastStatus == "running"
        VStack(alignment: .leading, spacing: 0) {
          HStack(alignment: .top, spacing: 6) {
            Text(automation.title).font(.system(size: 13, weight: .semibold)).foregroundStyle(palette.text)
              .lineLimit(2).minimumScaleFactor(0.85).frame(maxWidth: .infinity, minHeight: 32, alignment: .topLeading)
            BotPicture(bot: entry.who?.bot, picture: entry.who?.drawn?.head, size: 32)
          }
          Group {
            if let refused = entry.refused {
              Text(refused).foregroundStyle(palette.bad).lineLimit(3)
            } else if let since = entry.shown.since {
              Since(date: since, words: words).lineLimit(1)
            } else {
              Text(status(automation, words)).foregroundStyle(automation.lastStatus == "failed" ? palette.bad : palette.muted).lineLimit(2)
            }
          }
          .font(.system(size: 11.5)).minimumScaleFactor(0.85).padding(.top, 4)
          Spacer(minLength: 6)
          Button(intent: RunNow(automation.id)) {
            Text(running ? words("Running…") : words("Run now"))
              .font(.system(size: 13, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
              .foregroundStyle(running ? palette.muted : palette.card)
              .frame(maxWidth: .infinity).frame(height: 34)
              .background(running ? palette.fill : palette.text, in: .capsule)
          }
          .buttonStyle(.plain)
          .disabled(running)
          .invalidatableContent()
          .accessibilityLabel(running ? words("Running…") : words("Run now") + ": " + automation.title)
        }
        .padding(14)
      } else {
        Message(text: entry.shown.state == nil ? words.trouble(entry.shown.trouble ?? .unreachable)
          : entry.unset ? words("Hold this widget and choose Edit Widget to pick an automation.") : words("This automation is no longer there. Hold the widget to pick another."))
      }
    }
    .widgetURL((entry.automation.map { .automation($0.id) } ?? Tap.app).url(entry.shown.paired))
    .card(scheme)
  }

  private func status(_ automation: WidgetState.Automation, _ words: Words) -> String {
    guard let at = automation.lastRunAt.map(Date.init(milliseconds:)) else { return words("Has not run yet") }
    switch automation.lastStatus {
    case "running": return words("Started %@", words.when(at))
    case "failed": return words("Failed %@", words.when(at))
    case "stopped": return words("Stopped %@", words.when(at))
    case "missed": return words("Missed %@", words.when(at))
    default: return words("Last run %@", words.when(at))
    }
  }
}
