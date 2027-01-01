// Writing to a bot: its conversation opens with the keyboard up. Under it, others to open. Without the
// iPhone's microphone, until the app takes dictation on Android.
package ai.openkumi.widgets

import android.util.SizeF
import android.view.View
import android.widget.RemoteViews

class AskWidget : OurWidget() {
  override fun draw(scene: Scene, id: Int, size: SizeF): RemoteViews {
    val (words, state) = scene.words to scene.shown.state
    val setup = Setup.read(scene.context, id)
    // The widget names who it asks, so for one that is gone the main assistant can stand in.
    val who = state?.run { setup.ask?.let(::bot) ?: mainBot } ?: return message(scene, words.trouble(scene.shown.trouble ?: Trouble.Unreachable))
    // The same one picked twice is one.
    val others = (setup.bots.mapNotNull(state::bot).ifEmpty { state.bots.filter { !it.hidden } }).distinctBy { it.id }
      .take(minOf(4, ((size.width - 28) / 60).toInt()))
      .takeIf { size.height >= 48 + 8 + 62 + 4 + scene.tall(11.5f) + 16 }.orEmpty()
    return scene.views(R.layout.widget_ask).apply {
      setTextViewText(R.id.widget_text, words(R.string.widget_ask_bot, who.name))
      // With the others under it, which begin with the main assistant, its face would be there twice.
      if (others.isEmpty()) face(scene, who, 34f) else setViewVisibility(R.id.widget_face, View.GONE)
      setOnClickPendingIntent(R.id.widget_field, scene.tap("type", who.id))
      setOnClickPendingIntent(android.R.id.background, scene.tap("type", who.id))
      setViewVisibility(R.id.widget_bots, if (others.isEmpty()) View.GONE else View.VISIBLE)
      removeAllViews(R.id.widget_bots)
      others.forEach { bot ->
        addView(R.id.widget_bots, scene.views(R.layout.widget_ask_bot).apply {
          face(scene, bot, 52f)
          setTextViewText(R.id.widget_title, bot.name)
          setOnClickPendingIntent(R.id.widget_bot, scene.tap("chat", bot.id))
        })
      }
    }
  }
}
