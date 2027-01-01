// What each widget was set up with (SetupActivity.kt). Kept apart from what the app hands over: the
// phone can leave its computer and be paired with it again, and the widgets are still there.
package ai.openkumi.widgets

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

data class Setup(
  /** The artifact whose number is shown, whether its owner picked it or it was the first there, and whether its bot's face is shown. */
  val artifact: String? = null,
  val picked: Boolean = false,
  val face: Boolean = true,
  /** The bot to ask; none: the main assistant. */
  val ask: String? = null,
  /** The ones under it; none: the first ones in the owner's order. */
  val bots: List<String> = emptyList(),
  val automation: String? = null,
) {
  fun toJson(): JSONObject = JSONObject().put("artifact", artifact).put("picked", picked).put("face", face).put("ask", ask).put("bots", JSONArray(bots)).put("automation", automation)

  companion object {
    fun of(json: JSONObject) = Setup(
      json.text("artifact"), json.optBoolean("picked"), json.optBoolean("face", true), json.text("ask"),
      json.optJSONArray("bots")?.let { bots -> (0 until bots.length()).map(bots::getString) }.orEmpty(), json.text("automation"),
    )

    // Not in what the phone copies to another one: a widget there has another number, or the same one by chance.
    private fun file(context: Context, id: Int) = File(File(context.noBackupFilesDir, "widget-setups"), id.toString())

    fun read(context: Context, id: Int): Setup = runCatching { of(JSONObject(String(AtomicFile(file(context, id)).readFully()))) }.getOrDefault(Setup())
    fun write(context: Context, id: Int, setup: Setup) = file(context, id).run { parentFile?.mkdirs(); AtomicFile(this).put(setup.toJson().toString().toByteArray()) }
    fun forget(context: Context, id: Int) = AtomicFile(file(context, id)).delete()
  }
}
