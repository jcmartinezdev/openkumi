// What the widgets show: what the computer said last, asked for again when they are due (Work.kt), and
// kept on the phone for when they are only drawn anew, or the computer cannot be reached.
package ai.openkumi.widgets

import android.content.Context
import android.net.Uri
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject

class Shown(
  val paired: Paired?,
  /** What there is to show; with `trouble`, from the time before. */
  val state: WidgetState?,
  /** When the computer said it. */
  val at: Long?,
  val trouble: Trouble?,
) {
  /** When what is shown was heard, once it is old enough to say so: the computer is asleep, or out of reach. */
  val since: Long? get() = at?.takeIf { trouble != null && System.currentTimeMillis() - it > 3600_000 }
}

object Latest {
  private val turn = Mutex()

  /** What the computer says now. */
  suspend fun shown(context: Context): Shown = turn.withLock {
    val paired = Handed.readPaired(context) ?: return Shown(null, null, null, Trouble.Unpaired)
    val kept = JSONObject()
    try {
      val state = JSONObject(Computer(paired).ask("GET", "/api/widgets"))
      WidgetState(state)
      kept.put("state", state).put("at", System.currentTimeMillis())
    } catch (e: Exception) {
      val trouble = e as? Trouble ?: if (e is org.json.JSONException) Trouble.Unreachable else throw e
      kept.put("trouble", trouble.name).put("why", (trouble as? Trouble.Said)?.why)
      // Out of reach, what it said before still stands. Where it answered and there is nothing to
      // show from it, that does not: nor later, out of reach, once it has turned this phone away.
      if (trouble == Trouble.Unreachable) Handed.readLatest(context)?.let { before -> kept.put("state", before.opt("state")).put("at", before.opt("at")) }
    }
    Handed.writeLatest(context, paired, kept)
    shown(paired, kept)
  }

  /** What was heard last, without asking: for drawing at once. Without `state` and `trouble`, nothing was yet. */
  fun kept(context: Context): Shown {
    val paired = Handed.readPaired(context) ?: return Shown(null, null, null, Trouble.Unpaired)
    return shown(paired, Handed.readLatest(context) ?: JSONObject())
  }

  private fun shown(paired: Paired, kept: JSONObject) = Shown(
    paired,
    kept.optJSONObject("state")?.let { runCatching { WidgetState(it) }.getOrNull() },
    kept.number("at")?.toLong(),
    kept.text("trouble")?.let { Trouble.of(it, kept.text("why")) },
  )

  /** Runs an automation now, unless the phone leaves its computer before that is told to. */
  suspend fun run(context: Context, automation: String) {
    Computer(Handed.readPaired(context) ?: throw Trouble.Unpaired).ask("POST", "/api/automations/${Uri.encode(automation)}/run") { automation in Runs.starting }
  }
}
