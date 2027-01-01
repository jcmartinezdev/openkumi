// An artifact's number, how it moved and its small chart, worked out as the apps do for the tiles in
// the library (packages/client/src/artifacts.ts), and as the iPhone's widgets do (Numbers.swift).
package ai.openkumi.widgets

import android.icu.math.BigDecimal
import android.icu.text.CompactDecimalFormat
import android.icu.text.NumberFormat
import java.util.Locale
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** The number as a tile shows it, with its unit. Long ones are shortened, such as 540K. A half goes up, as in the app on Android. */
fun glanceNumber(glance: Glance, locale: Locale): String {
  val size = abs(glance.value)
  val format = if (size >= 100_000) {
    CompactDecimalFormat.getInstance(locale, CompactDecimalFormat.CompactStyle.SHORT).apply {
      setSignificantDigitsUsed(false)
      maximumFractionDigits = 1
    }
  } else {
    NumberFormat.getInstance(locale).apply { maximumFractionDigits = if (size < 10) 2 else if (size < 100) 1 else 0 }
  }
  format.minimumFractionDigits = 0
  format.roundingMode = BigDecimal.ROUND_HALF_UP
  return glance.prefix + format.format(glance.value) + glance.suffix
}

class Change(val percent: Int, val tone: Tone) {
  enum class Tone { GOOD, BAD, QUIET }
  val text: String get() = if (percent > 0) "▲ $percent%" else if (percent < 0) "▼ ${-percent}%" else "0%"
}

/** How the number moved since the period before, and whether that is good news. None without one to compare. */
fun glanceChange(glance: Glance): Change? {
  val previous = glance.previous?.takeIf { it != 0.0 } ?: return null
  val moved = floor((glance.value - previous) / abs(previous) * 100 + 0.5)
  if (!moved.isFinite() || abs(moved) >= 1e9) return null
  val percent = moved.toInt()
  return Change(percent, if (percent == 0) Change.Tone.QUIET else if ((percent > 0) == (glance.better != "down")) Change.Tone.GOOD else Change.Tone.BAD)
}

/** `down`: below zero it hangs, and its foot is the round one. `strong`: one of the values the number is about. */
class Bar(val x: Float, val y: Float, val width: Float, val height: Float, val down: Boolean, val strong: Boolean)

/** Bars from zero, up or (for values below it) down, in a box of this size: of the newest values, where there is no place for all. */
fun glanceBars(all: List<Double>, width: Float, height: Float, recent: Int): List<Bar> {
  val values = all.takeLast(((width + 1) / 2).toInt().coerceAtLeast(0))
  val n = values.size
  if (n < 2 || width <= 0 || height <= 0) return emptyList()
  val high = max(values.max(), 0.0)
  val low = min(values.min(), 0.0)
  val span = (high - low).takeIf { it != 0.0 } ?: 1.0
  val zero = 4 + high / span * (height - 4)
  // Narrower than the app's tile: bars that would not fit with three between them get one.
  val gap = if (n > 40 || 4 * n - 3 > width) 1f else 3f
  val wide = max(1f, (width - gap * (n - 1)) / n)
  return values.mapIndexed { i, value ->
    val tall = max(2.0, abs(value) / span * (height - 4))
    Bar(i * (wide + gap), (if (value < 0) zero else zero - tall).toFloat(), wide, tall.toFloat(), value < 0, recent == 0 || i >= n - recent)
  }
}

/** The points of a line in a box of this size. The lowest sits a little above the foot, so the area under the line has some body. */
fun glanceLine(values: List<Double>, width: Float, height: Float): List<Pair<Float, Float>> {
  val n = values.size
  if (n < 2 || width <= 0 || height <= 0) return emptyList()
  val low = values.min()
  val span = (values.max() - low).takeIf { it != 0.0 } ?: 1.0
  return values.mapIndexed { i, value -> i * width / (n - 1) to (3 + (1 - (value - low) / span) * (height * 0.78 - 3)).toFloat() }
}
