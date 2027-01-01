// Several artifacts at once: the ones with a number that were changed last, a row each, as many as fit.
package ai.openkumi.widgets

import android.util.SizeF
import android.view.View
import android.widget.RemoteViews

class LibraryWidget : OurWidget() {
  override fun draw(scene: Scene, id: Int, size: SizeF): RemoteViews {
    val (words, state) = scene.words to scene.shown.state
    if (state == null) return message(scene, words.trouble(scene.shown.trouble ?: Trouble.Unreachable))
    if (state.artifacts.isEmpty()) return message(scene, words(R.string.widget_no_artifacts))
    val tall = maxOf(46f, scene.tall(13f) + scene.tall(11.5f) + 1)
    val room = size.height - 18 - (if (scene.shown.since == null) 0f else scene.tall(11.5f))
    val fit = (room / tall).toInt().coerceIn(1, 8)
    return scene.views(R.layout.widget_library).apply {
      removeAllViews(R.id.widget_rows)
      state.ranked.take(fit).forEach { addView(R.id.widget_rows, row(scene, state, it, size)) }
      // A few at the top of a tall widget rather than in the middle of it.
      setInt(R.id.widget_rows, "setGravity", if (state.artifacts.size < fit) android.view.Gravity.TOP else android.view.Gravity.CENTER_VERTICAL)
      foot(scene, null)
      setOnClickPendingIntent(android.R.id.background, scene.tap("library"))
    }
  }

  private fun row(scene: Scene, state: WidgetState, page: Artifact, size: SizeF) = scene.views(R.layout.widget_library_row).apply {
    val (bot, glance) = state.bot(page.botId) to page.glance
    face(scene, bot, 32f)
    setTextViewText(R.id.widget_title, page.title)
    line(R.id.widget_label, glance?.label ?: bot?.name)
    setViewVisibility(R.id.widget_numbers, if (glance == null) View.GONE else View.VISIBLE)
    number(scene, glance, 15f, 72f, plain = true)
    chart(scene, glance, scene.drawn(bot)?.color, if (size.width >= 250) 56f else 0f, 24f, last = 14)
    setOnClickPendingIntent(R.id.widget_row, scene.tap("artifact", page.id))
  }
}
