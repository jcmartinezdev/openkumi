// What a widget can be set up with: hold it, then Edit Widget. The lists come from the computer.
import AppIntents
import Foundation

/**
 * One kept in a widget's settings that is not on the list now (deleted, or the computer has not
 * answered yet) stays what it is, by its id: iOS drops one nothing is given for, and the widget
 * would quietly show another.
 */
private func each<Choice: AppEntity>(_ ids: [Choice.ID], _ all: [Choice], missing: (Choice.ID) -> Choice) -> [Choice] {
  ids.map { id in all.first { $0.id == id } ?? missing(id) }
}

/** The list to choose from: what the computer says now, or said last. */
private func current() async -> WidgetState? { await Latest.shared.shown().state }

struct ArtifactChoice: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Artifact"
  static let defaultQuery = ArtifactQuery()
  var id: String
  var title: String
  var bot: String
  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)", subtitle: "\(bot)") }
}

struct ArtifactQuery: EntityQuery {
  private func all() async -> [ArtifactChoice] {
    let state = await current()
    return ranked(state).map { ArtifactChoice(id: $0.id, title: $0.title, bot: state?.bot($0.botId)?.name ?? "") }
  }
  func entities(for ids: [String]) async throws -> [ArtifactChoice] { each(ids, await all()) { ArtifactChoice(id: $0, title: "…", bot: "") } }
  func suggestedEntities() async throws -> [ArtifactChoice] { await all() }
  func defaultResult() async -> ArtifactChoice? { await all().first }
}

/** The artifacts with a number first, each half with the one changed last first. */
func ranked(_ state: WidgetState?) -> [WidgetState.Artifact] {
  let all = state?.artifacts ?? []
  return all.filter { $0.glance != nil } + all.filter { $0.glance == nil }
}

struct BotChoice: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Bot"
  static let defaultQuery = BotQuery()
  var id: String
  var name: String
  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct BotQuery: EntityQuery {
  private func all() async -> [BotChoice] { await current()?.bots.map { BotChoice(id: $0.id, name: $0.name) } ?? [] }
  func entities(for ids: [String]) async throws -> [BotChoice] {
    let state = await current()
    return ids.map { id in BotChoice(id: id, name: state?.bot(id)?.name ?? "…") }
  }
  func suggestedEntities() async throws -> [BotChoice] { await all() }
}

struct AutomationChoice: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Automation"
  static let defaultQuery = AutomationQuery()
  var id: String
  var title: String
  var bot: String
  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)", subtitle: "\(bot)") }
}

// No default: a button that runs something runs what its owner picked, and nothing else.
struct AutomationQuery: EntityQuery {
  private func all() async -> [AutomationChoice] {
    let state = await current()
    return state?.automations.map { AutomationChoice(id: $0.id, title: $0.title, bot: state?.bot($0.botId)?.name ?? "") } ?? []
  }
  func entities(for ids: [String]) async throws -> [AutomationChoice] { each(ids, await all()) { AutomationChoice(id: $0, title: "…", bot: "") } }
  func suggestedEntities() async throws -> [AutomationChoice] { await all() }
}
