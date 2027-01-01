// An artifact's number, with its chart.
package ai.openkumi.widgets

import android.util.SizeF
import android.view.View
import android.widget.RemoteViews

class ArtifactWidget : OurWidget() {
  override fun draw(scene: Scene, id: Int, size: SizeF): RemoteViews {
    val (words, state) = scene.words to scene.shown.state
    if (state == null) return message(scene, words.trouble(scene.shown.trouble ?: Trouble.Unreachable))
    val setup = Setup.read(scene.context, id)
    val page = state.artifacts.firstOrNull { it.id == setup.artifact } ?: state.ranked.firstOrNull()?.takeIf { !setup.picked }
    // One that was picked and is gone is not made up for with another.
    if (page == null) return if (state.artifacts.isEmpty()) message(scene, words(R.string.widget_no_artifacts)) else message(scene, words(R.string.widget_artifact_gone), SetupActivity.tap(scene.context, id))
    // None was picked: it stays with the one it began with, rather than go along with whichever changed last.
    if (setup.artifact != page.id) Setup.write(scene.context, id, setup.copy(artifact = page.id))
    val wide = size.width >= 250
    val low = size.height < LOW || (wide && size.height < 32 + 36 + scene.tall(33f) + 2 + scene.tall(12f) + 3 + scene.tall(11.5f))
    // In the narrowest, its place goes to the number.
    val face = setup.face && (!low || size.width >= 160)
    val views = when {
      low -> low(scene, page, size, face)
      wide -> wide(scene, page, size)
      else -> small(scene, page, size, face)
    }
    val bot = state.bot(page.botId)
    if (face) views.face(scene, bot, 36f) else views.setViewVisibility(R.id.widget_face, View.GONE)
    views.setTextViewText(R.id.widget_title, page.title)
    views.setOnClickPendingIntent(android.R.id.background, scene.tap("artifact", page.id))
    return views
  }

  private fun small(scene: Scene, page: Artifact, size: SizeF, face: Boolean) = scene.views(R.layout.widget_artifact_small).apply {
    val (words, glance) = scene.words to page.glance
    val lines = if (glance == null) 4 else if (face) 2 else 1
    setInt(R.id.widget_title, "setMaxLines", lines)
    number(scene, glance, 29f, size.width - 28)
    foot(scene, glance?.label ?: words(R.string.widget_refreshed, words.whenAt(page.refreshed)))
    // What the text above leaves, and not more than looks like a chart.
    val text = 14 + maxOf(32f, scene.tall(13f, lines)) + 4 + scene.tall(29f) + 2 + scene.tall(11.5f) + 8
    chart(scene, glance, color(scene, page), size.width, minOf(size.height - text, size.height * 0.45f), if (glance?.bars == true) 14f else 0f)
  }

  private fun wide(scene: Scene, page: Artifact, size: SizeF) = scene.views(R.layout.widget_artifact_wide).apply {
    val (words, glance) = scene.words to page.glance
    val chart = if (drawable(glance)) (size.width * 0.42f).coerceIn(110f, 260f) else 0f
    line(R.id.widget_bot, scene.shown.state?.bot(page.botId)?.name)
    number(scene, glance, 33f, size.width - 32 - (if (chart > 0) chart + 12 else 0f))
    line(R.id.widget_label, glance?.label)
    foot(scene, "${if (page.failed) words(R.string.widget_refresh_failed) else words.frequency(page.every)} · ${words.whenAt(page.refreshed)}")
    chart(scene, glance, color(scene, page), chart, (size.height * 0.5f).coerceIn(50f, 130f))
  }

  /** One row high, or not much more. */
  private fun low(scene: Scene, page: Artifact, size: SizeF, face: Boolean) = scene.views(R.layout.widget_artifact_low).apply {
    val (words, glance) = scene.words to page.glance
    val chart = if (drawable(glance) && size.width >= 250) size.width * 0.26f else 0f
    number(scene, glance, 20f, size.width - 28 - (if (face) 46 else 0) - (if (chart > 0) chart + 12 else 0f))
    val room = size.height - 12 >= scene.tall(13f) + scene.tall(20f) + scene.tall(11.5f)
    foot(scene, (if (glance == null) words(R.string.widget_refreshed, words.whenAt(page.refreshed)) else glance.label).takeIf { room || glance == null })
    // That a number is an old one is said all the same, in the place of what it is called.
    setViewVisibility(R.id.widget_title, if (!room && glance != null && scene.shown.since != null) View.GONE else View.VISIBLE)
    chart(scene, glance, color(scene, page), chart, minOf(size.height * 0.5f, 44f), last = 20)
  }

  private fun color(scene: Scene, page: Artifact) = scene.drawn(scene.shown.state?.bot(page.botId))?.color
}
