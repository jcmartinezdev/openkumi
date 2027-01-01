// Running an automation, without opening the app.
package ai.openkumi.widgets

import android.app.KeyguardManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import java.util.concurrent.ConcurrentHashMap

class RunWidget : OurWidget() {
  override fun draw(scene: Scene, id: Int, size: SizeF): RemoteViews {
    val (words, state) = scene.words to scene.shown.state
    if (state == null) return message(scene, words.trouble(scene.shown.trouble ?: Trouble.Unreachable))
    // No default: a button that runs something runs what its owner picked, and nothing else.
    val picked = Setup.read(scene.context, id).automation
    val automation = state.automations.firstOrNull { it.id == picked }
      ?: return message(scene, words(if (picked == null) R.string.widget_pick_automation else R.string.widget_automation_gone), SetupActivity.tap(scene.context, id))
    val running = automation.lastStatus == "running" || automation.id in Runs.starting
    return scene.views(R.layout.widget_run).apply {
      setTextViewText(R.id.widget_title, automation.title)
      // In the lowest, its place goes to how the last run went.
      val roomy = size.height >= 28 + 32 + 4 + scene.tall(11.5f) + 6 + 40
      if (roomy) face(scene, state.bot(automation.botId), 32f) else setViewVisibility(R.id.widget_face, View.GONE)
      setInt(R.id.widget_title, "setMaxLines", if (roomy) 2 else 1)
      val refused = Runs.refused(automation.id)
      foot(scene, refused ?: status(automation, words), if (refused != null || automation.lastStatus == "failed") R.color.widget_bad else R.color.widget_muted, first = refused != null)
      setTextViewText(R.id.widget_button, words(if (running) R.string.widget_running else R.string.widget_run_now))
      ink(scene, R.id.widget_button, if (running) R.color.widget_muted else R.color.widget_card)
      setInt(R.id.widget_button, "setBackgroundResource", if (running) R.drawable.widget_button_off else R.drawable.widget_button)
      setContentDescription(R.id.widget_button, if (running) words(R.string.widget_running) else "${words(R.string.widget_run_now)}: ${automation.title}")
      val open = scene.tap("automation", automation.id)
      setOnClickPendingIntent(android.R.id.background, open)
      setOnClickPendingIntent(R.id.widget_button, if (running) open else RunTap.of(scene.context, automation.id))
    }
  }

  private fun status(automation: Automation, words: Words): String {
    val at = words.whenAt(automation.lastRunAt ?: return words(R.string.widget_not_run))
    return words(when (automation.lastStatus) {
      "running" -> R.string.widget_started
      "failed" -> R.string.widget_failed
      "stopped" -> R.string.widget_stopped
      "missed" -> R.string.widget_missed
      else -> R.string.widget_last_run
    }, at)
  }

  /** The automations the widgets there have a button for. */
  fun automations(context: Context): Set<String> = Widgets.placed(context, this).toList().mapNotNull { Setup.read(context, it).automation }.toSet()
}

/** What the phone knows of the runs it asked for, which it needs to for a minute at most. */
object Runs {
  private const val LASTS = 60_000L
  private class Refusal(val why: String, val at: Long)

  /** Tapped, and the computer has not answered yet. */
  val starting: MutableSet<String> = ConcurrentHashMap.newKeySet()
  private val refusals = ConcurrentHashMap<String, Refusal>()

  fun refuse(automation: String, why: String) { refusals[automation] = Refusal(why, System.currentTimeMillis()) }
  fun clear(automation: String) { refusals.remove(automation) }
  /** Why the last tap on Run now ran nothing, which the widget says for a minute. */
  fun refused(automation: String): String? = refusals[automation]?.takeIf { System.currentTimeMillis() - it.at < LASTS }?.why
  /** In how long there is one less to say, in milliseconds. */
  fun next(): Long? = refusals.values.map { it.at + LASTS - System.currentTimeMillis() }.filter { it > 0 }.minOrNull()
}

/** The widget's button. */
class RunTap : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val app = context.applicationContext
    val automation = intent.data?.schemeSpecificPart ?: return
    // On a locked phone, only for who can unlock it.
    if (app.getSystemService(KeyguardManager::class.java).isDeviceLocked) {
      Runs.refuse(automation, Words(app, Handed.readPaired(app))(R.string.widget_unlock))
      Work.later(app, 60_000)
    } else if (Runs.starting.add(automation)) {
      Runs.clear(automation)
      if (!Work.run(app, automation)) {
        Runs.starting.remove(automation)
        Runs.refuse(automation, Words(app, Handed.readPaired(app))(R.string.widget_not_started))
      }
    }
    // At once: the tap shows before the computer has answered.
    val widget = RunWidget()
    Widgets.redraw(app, widget, Widgets.placed(app, widget))
  }

  companion object {
    fun of(context: Context, automation: String): PendingIntent = PendingIntent.getBroadcast(
      context, 0, Intent(context, RunTap::class.java).setData(Uri.fromParts("automation", automation, null)), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}
