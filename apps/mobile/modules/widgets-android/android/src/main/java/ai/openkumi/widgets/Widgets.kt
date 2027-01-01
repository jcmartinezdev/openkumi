// OpenKumi on Android's home screen: an artifact's number, several of them, writing to a bot, and
// running an automation. They are drawn by the app's own program, which Android starts for a moment
// when one is due (Work.kt), with its screens closed: what they show is asked of the computer itself
// (Computer.kt) with what the app handed over (Handed.kt).
//
// The iPhone's are modules/widgets, in Swift. What the two show, and how, is meant to be the same.
package ai.openkumi.widgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.util.SizeF
import android.widget.RemoteViews
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** Below this height, in dp, a widget is one row high. */
const val LOW = 110f

abstract class OurWidget : AppWidgetProvider() {
  /** One widget, in a size it can have, in dp. */
  abstract fun draw(scene: Scene, id: Int, size: SizeF): RemoteViews

  /** One was added, the phone was started, or the app is a newer one. */
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val app = context.applicationContext
    aside { Widgets.redraw(app, this, ids) }
    Work.now(app)
  }

  /** It was made larger or smaller. */
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    val app = context.applicationContext
    aside { Widgets.redraw(app, this, intArrayOf(id)) }
  }

  override fun onDeleted(context: Context, ids: IntArray) = ids.forEach { Setup.forget(context, it) }

  private fun aside(work: () -> Unit) {
    val pending = goAsync()
    scope.launch {
      try {
        work()
      } finally {
        pending.finish()
      }
    }
  }

  private companion object {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
  }
}

object Widgets {
  val all: List<OurWidget> = listOf(ArtifactWidget(), LibraryWidget(), AskWidget(), RunWidget())

  /** The ones on the home screen. */
  fun placed(context: Context, widget: OurWidget): IntArray = AppWidgetManager.getInstance(context)?.getAppWidgetIds(ComponentName(context, widget.javaClass)) ?: IntArray(0)

  /** Draws them anew from what was heard last, which is read when it is their turn: by then it may be newer. */
  fun redraw(context: Context) = all.forEach { redraw(context, it, placed(context, it)) }

  @Synchronized
  fun redraw(context: Context, widget: OurWidget, ids: IntArray) = show(context, Latest.kept(context), widget, ids)

  /** Draws them all, or those of `ids`. */
  fun show(context: Context, shown: Shown) = all.forEach { show(context, shown, it, placed(context, it)) }

  /** One after the other, for none to be drawn from a computer the phone left while it was asked. */
  @Synchronized
  fun show(context: Context, shown: Shown, widget: OurWidget, ids: IntArray) {
    // Not heard from the computer yet: they stay empty for the moment that takes.
    if (ids.isEmpty() || (shown.state == null && shown.trouble == null)) return
    if (shown.paired?.pass != Handed.readPaired(context)?.pass) return
    val manager = AppWidgetManager.getInstance(context)
    val scene = Scene(context, shown)
    for (id in ids) {
      try {
        manager.updateAppWidget(id, views(scene, widget, id, manager.getAppWidgetOptions(id)))
      } catch (e: Exception) {
        // One that cannot be drawn stays as it was, and does not take the app down with it.
        Log.w("OpenKumiWidgets", "${widget.javaClass.simpleName} could not be drawn", e)
      }
    }
  }

  /** A widget in every size the phone says it has: upright and on its side, folded and open. */
  private fun views(scene: Scene, widget: OurWidget, id: Int, options: Bundle): RemoteViews {
    if (Build.VERSION.SDK_INT >= 31) {
      @Suppress("DEPRECATION")
      val sizes = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES).orEmpty().distinct().take(16)
      if (sizes.isNotEmpty()) return RemoteViews(sizes.associateWith { widget.draw(scene, id, it) })
    }
    fun side(name: String, otherwise: Float) = options.getInt(name).toFloat().takeIf { it > 0 } ?: otherwise
    fun size(width: String, height: String) = SizeF(side(width, 160f), side(height, 160f))
    return RemoteViews(
      widget.draw(scene, id, size(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)),
      widget.draw(scene, id, size(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)),
    )
  }
}
