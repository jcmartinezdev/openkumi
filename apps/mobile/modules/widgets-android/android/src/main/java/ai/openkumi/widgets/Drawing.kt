// What the widgets are drawn with: a bot's head, a number with how it moved, an artifact's small
// chart, and the taps. The layouts are in res/layout, the colours in res/values and res/values-night,
// where the phone changes from light to dark by itself.
package ai.openkumi.widgets

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import androidx.annotation.ColorRes
import androidx.annotation.LayoutRes
import kotlin.math.min
import kotlin.math.roundToInt

/** What the widgets drawn at one go have in common. */
class Scene(val context: Context, val shown: Shown) {
  val words = Words(context, shown.paired)
  private val metrics = context.resources.displayMetrics
  private val faces = mutableMapOf<String, Drawn?>()

  fun drawn(bot: Bot?): Drawn? = bot?.let { faces.getOrPut(it.id) { Handed.readBot(context, it.id) } }
  fun views(@LayoutRes layout: Int) = RemoteViews(context.packageName, layout)
  fun px(dp: Float): Int = (dp * metrics.density).roundToInt()
  fun bitmap(width: Float, height: Float): Bitmap = Bitmap.createBitmap(px(width).coerceAtLeast(1), px(height).coerceAtLeast(1), Bitmap.Config.ARGB_8888).apply { density = metrics.densityDpi }

  // ---- how much room a text takes, in dp: for what is left for a chart

  private fun paint(sp: Float, bold: Boolean) = Paint().apply {
    textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, metrics)
    typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.create("sans-serif-medium", Typeface.NORMAL)
  }
  fun tall(sp: Float, lines: Int = 1): Float = paint(sp, false).fontMetrics.let { (it.descent - it.ascent) * lines / metrics.density }
  fun wide(text: String, sp: Float, bold: Boolean = false): Float = paint(sp, bold).measureText(text) / metrics.density
  /** The size at which a number fits, no larger than `most` and no smaller than half of that. */
  fun fitting(text: String, most: Float, room: Float): Float = (most * (room / wide(text, most, bold = true))).coerceIn(most / 2, most)

  /** The colours as they are on a light phone, or a dark one. */
  fun dress(night: Boolean): Context = context.createConfigurationContext(
    Configuration(context.resources.configuration).apply { uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or (if (night) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO) },
  )
  val night: Boolean get() = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
}

// ---- text

fun RemoteViews.ink(scene: Scene, view: Int, @ColorRes color: Int) {
  // Where the phone can, it follows a change to dark by itself.
  if (Build.VERSION.SDK_INT >= 31) setColor(view, "setTextColor", color) else setTextColor(view, scene.context.getColor(color))
}

/** A line of text, or nothing of it where there is none. */
fun RemoteViews.line(view: Int, text: String?) {
  setViewVisibility(view, if (text.isNullOrEmpty()) View.GONE else View.VISIBLE)
  setTextViewText(view, text ?: "")
}

/** The line under a number; or, while the computer cannot be reached, since when what is shown stands. `first`: the line comes before that. */
fun RemoteViews.foot(scene: Scene, text: String?, @ColorRes color: Int = R.color.widget_muted, first: Boolean = false) {
  val words = scene.words
  val from = scene.shown.since?.takeIf { !first }?.let { words(R.string.widget_from, words.whenAt(it)) }
  line(R.id.widget_foot, from ?: text)
  ink(scene, R.id.widget_foot, if (from == null) color else R.color.widget_muted)
  setTextViewCompoundDrawablesRelative(R.id.widget_foot, if (from == null) 0 else R.drawable.widget_offline, 0, 0, 0)
  setContentDescription(R.id.widget_foot, from?.let { "$it. ${words(R.string.widget_unreachable)}" } ?: text)
}

/** An artifact's number, as large as fits in `room` up to `most`, and how it moved. `plain`: without a tint behind it. */
fun RemoteViews.number(scene: Scene, glance: Glance?, most: Float, room: Float, plain: Boolean = false) {
  val text = glance?.let { glanceNumber(it, scene.words.locale) }
  val change = glance?.let(::glanceChange)
  line(R.id.widget_number, text)
  if (text != null) setTextViewTextSize(R.id.widget_number, TypedValue.COMPLEX_UNIT_SP, scene.fitting(text, most, room - (if (change == null || plain) 0f else scene.wide(change.text, 10.5f) + 20)))
  line(R.id.widget_change, change?.text)
  if (change == null) return
  val (color, tint) = when (change.tone) {
    Change.Tone.GOOD -> R.color.widget_good to R.drawable.widget_good
    Change.Tone.BAD -> R.color.widget_bad to R.drawable.widget_bad
    Change.Tone.QUIET -> R.color.widget_muted to R.drawable.widget_quiet
  }
  ink(scene, R.id.widget_change, color)
  if (!plain) setInt(R.id.widget_change, "setBackgroundResource", tint)
  setContentDescription(R.id.widget_change, when {
    change.percent > 0 -> scene.words(R.string.widget_up, change.percent)
    change.percent < 0 -> scene.words(R.string.widget_down, -change.percent)
    else -> scene.words(R.string.widget_unmoved)
  })
}

/** A few words in the middle of a widget with nothing to show. */
fun message(scene: Scene, text: String, tap: PendingIntent = scene.tap("app")): RemoteViews = scene.views(R.layout.widget_message).apply {
  setTextViewText(R.id.widget_text, text)
  setOnClickPendingIntent(android.R.id.background, tap)
}

// ---- pictures

/** A bot's head as the app drew it, or, until it has, its emoji. `size` is in dp. */
fun Scene.head(bot: Bot?, size: Float): Bitmap = drawn(bot)?.head ?: bitmap(size, size).also {
  val side = it.width.toFloat()
  val canvas = Canvas(it)
  canvas.drawCircle(side / 2, side / 2, side / 2, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x29808088 })
  canvas.emoji(bot?.emoji ?: "🤖", side / 2, side / 2, side * 0.56f)
}

fun RemoteViews.face(scene: Scene, bot: Bot?, size: Float) {
  setViewVisibility(R.id.widget_face, View.VISIBLE)
  setImageViewBitmap(R.id.widget_face, scene.head(bot, size))
}

/** An emoji with its middle at a place, at a size in pixels. */
fun Canvas.emoji(text: String, x: Float, y: Float, size: Float) {
  val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = size; textAlign = Paint.Align.CENTER }
  drawText(text, x, y - (paint.fontMetrics.ascent + paint.fontMetrics.descent) / 2, paint)
}

fun drawable(glance: Glance?) = glance != null && glance.series.size > 1

/**
 * An artifact's chart in its bot's colour, in a box of this size in dp. `inset` is room left around
 * bars at the sides and the foot; a line runs from edge to edge. `last`: only the last values, for a small place.
 */
fun RemoteViews.chart(scene: Scene, glance: Glance?, color: String?, width: Float, height: Float, inset: Float = 0f, last: Int? = null) {
  val shows = drawable(glance) && height >= 18 && width > 2 * inset
  setViewVisibility(R.id.widget_chart, if (shows) View.VISIBLE else View.GONE)
  if (!shows) return
  fun drawn(night: Boolean) = draw(scene, glance!!, color, width, height, inset, last, scene.dress(night).getColor(R.color.widget_text))
  if (Build.VERSION.SDK_INT >= 31) setIcon(R.id.widget_chart, "setImageIcon", Icon.createWithBitmap(drawn(false)), Icon.createWithBitmap(drawn(true)))
  else setImageViewBitmap(R.id.widget_chart, drawn(scene.night))
}

private fun draw(scene: Scene, glance: Glance, color: String?, width: Float, height: Float, inset: Float, last: Int?, text: Int): Bitmap {
  // The cloud's grey, for a bot the app has not told of yet.
  val own = runCatching { Color.parseColor(color) }.getOrDefault(0xffc9ccd6.toInt())
  val values = if (last == null) glance.series else glance.series.takeLast(last)
  val bitmap = scene.bitmap(width, height)
  val canvas = Canvas(bitmap).apply { scale(bitmap.width / width, bitmap.height / height) }
  val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  if (glance.bars) {
    for (bar in glanceBars(values, width - 2 * inset, height - inset, glance.recent)) {
      val round = min(2.5f, bar.width / 2)
      val (top, foot) = if (bar.down) 0f to round else round to 0f
      val path = Path().apply { addRoundRect(RectF(bar.x, bar.y, bar.x + bar.width, bar.y + bar.height).apply { offset(inset, 0f) }, floatArrayOf(top, top, top, top, foot, foot, foot, foot), Path.Direction.CW) }
      canvas.drawPath(path, paint.apply { this.color = own; alpha = if (bar.strong) 255 else 82 })
    }
  } else {
    val points = glanceLine(values, width, height)
    val line = Path().apply { points.forEachIndexed { i, (x, y) -> if (i == 0) moveTo(x, y) else lineTo(x, y) } }
    val area = Path(line).apply { lineTo(width, height); lineTo(0f, height); close() }
    canvas.drawPath(area, Paint(Paint.ANTI_ALIAS_FLAG).apply { shader = LinearGradient(0f, 0f, 0f, height, own and 0xffffff or (107 shl 24), own and 0xffffff, Shader.TileMode.CLAMP) })
    canvas.drawPath(line, paint.apply {
      // A step towards the text's: a pale bot's line still reads on its card.
      this.color = mix(own, text, 0.22f)
      style = Paint.Style.STROKE
      strokeWidth = if (last == null) 2f else 1.5f
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
    })
  }
  return bitmap
}

private fun mix(a: Int, b: Int, amount: Float): Int {
  fun part(of: (Int) -> Int) = (of(a) + (of(b) - of(a)) * amount).roundToInt()
  return Color.rgb(part(Color::red), part(Color::green), part(Color::blue))
}

// ---- taps

/** What a tap on a widget opens in the app: a link, which apps/mobile/src/widgets.ts reads. */
fun Scene.tap(what: String, id: String? = null): PendingIntent {
  val link = Uri.Builder().scheme("openkumi").authority("widget").appendPath(what).apply { if (id != null) appendQueryParameter("id", id) }.build()
  return PendingIntent.getActivity(context, 0, Intent(Intent.ACTION_VIEW, link).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
}
