// What the computer tells the widgets: `WidgetState` in packages/shared/src/types.ts.
package ai.openkumi.widgets

import org.json.JSONObject

class Bot(val id: String, val name: String, val emoji: String, val formerIds: List<String>, val hidden: Boolean)

class Artifact(
  val id: String,
  val botId: String,
  val title: String,
  /** Minutes between reads. Zero is by hand only. */
  val every: Int,
  /** In milliseconds since 1970, as every time from the computer. */
  val refreshed: Long,
  val glance: Glance?,
  val failed: Boolean,
)

/** The one number an artifact leads with: `ArtifactGlance` in packages/shared/src/artifacts.ts. */
class Glance(
  val label: String,
  val value: Double,
  val previous: Double?,
  val series: List<Double>,
  val bars: Boolean,
  /** Which way is good news: "up" or "down". */
  val better: String?,
  val prefix: String,
  val suffix: String,
  /** How many of the last values the number is about. */
  val recent: Int,
)

class Automation(val id: String, val botId: String, val title: String, val lastRunAt: Long?, val lastStatus: String?)

class WidgetState(json: JSONObject) {
  private val main: String = json.getString("main")
  val bots: List<Bot> = json.getJSONArray("bots").objects().map {
    Bot(it.getString("id"), it.getString("name"), it.text("emoji") ?: "", it.optJSONArray("formerIds")?.let { ids -> (0 until ids.length()).map(ids::getString) }.orEmpty(), it.optBoolean("hidden"))
  }
  val artifacts: List<Artifact> = json.getJSONArray("artifacts").objects().map {
    Artifact(it.getString("id"), it.getString("botId"), it.getString("title"), it.getInt("every"), it.getLong("refreshed"), it.optJSONObject("glance")?.let(::glance), it.optBoolean("failed"))
  }
  val automations: List<Automation> = json.getJSONArray("automations").objects().map {
    Automation(it.getString("id"), it.getString("botId"), it.getString("title"), it.number("lastRunAt")?.toLong(), it.text("lastStatus"))
  }

  /** A bot by its id, or by one it had before: a widget set up then names it that way. */
  fun bot(id: String): Bot? = bots.firstOrNull { it.id == id } ?: bots.firstOrNull { id in it.formerIds }
  val mainBot: Bot? get() = bot(main)

  /** The artifacts with a number first, each half with the one changed last first. */
  val ranked: List<Artifact> get() = artifacts.sortedBy { it.glance == null }

  private fun glance(json: JSONObject): Glance? {
    val series = json.optJSONArray("series")
    return Glance(
      json.text("label") ?: "", json.number("value") ?: return null, json.number("previous"),
      series?.let { (0 until it.length()).map(it::optDouble).filter(Double::isFinite) }.orEmpty(),
      json.text("chart") == "bars", json.text("better"), json.text("prefix") ?: "", json.text("suffix") ?: "", json.optInt("recent"),
    )
  }
}
